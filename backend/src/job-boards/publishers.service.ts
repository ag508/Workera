import { readFileSync } from 'fs';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import axios from 'axios';
import { unseal } from '../common/secrets';
import { Job } from '../database/entities/job.entity';
import { BoardSettings } from './settings.service';
import { salaryText } from './feed';

const TIMEOUT = 15000;
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface Sent {
  externalId?: string;
  url?: string;
}

/** The board's answer in words, never with the token that is part of the request. */
export class BoardError extends Error {
  constructor(
    message: string,
    /** Whether the same request may succeed later. Never after a timeout: it may have worked. */
    readonly temporary = false,
  ) {
    super(message);
  }
}

/** Talks to the platforms that Workeon posts to directly. */
@Injectable()
export class PublishersService {
  private readonly logger = new Logger(PublishersService.name);
  private googleToken?: { value: string; until: number };

  constructor(private readonly jwt: JwtService) {}

  // ---- Telegram -----------------------------------------------------------------------

  /** Checks the bot and that it may write in the channel; returns the channel's name. */
  async telegramChannel(settings: BoardSettings): Promise<string> {
    const bot = await this.telegram(settings, 'getMe', {});
    const chat = await this.telegram(settings, 'getChat', { chat_id: settings.channel });
    const member = await this.telegram(settings, 'getChatMember', { chat_id: settings.channel, user_id: bot.id });
    if (chat.type === 'channel' && !(member.status === 'administrator' && member.can_post_messages)) {
      throw new BoardError(`Make @${bot.username} an administrator of the channel who may post messages`);
    }
    return chat.title || settings.channel;
  }

  async toTelegram(settings: BoardSettings, job: Job, link: string, messageId?: string): Promise<Sent> {
    const facts = [job.location, salaryText(job)].filter(Boolean).map(escape).join('\n');
    const about = job.description.replace(/\s+/g, ' ').trim();
    const text = [
      `<b>${escape(job.title)}</b>`,
      facts,
      escape(about.length > 600 ? `${about.slice(0, 600)}...` : about),
      `<a href="${escape(link)}">Apply here</a>`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const body = { chat_id: settings.channel, text, parse_mode: 'HTML' };
    const message = messageId
      ? await this.telegram(settings, 'editMessageText', { ...body, message_id: Number(messageId) })
      : await this.telegram(settings, 'sendMessage', body);
    const id = messageId || String(message.message_id);
    const name = message?.chat?.username;
    return { externalId: id, url: name ? `https://t.me/${name}/${id}` : undefined };
  }

  /** Telegram lets a bot delete only recent messages, so an old one says that the job is closed. */
  async closeOnTelegram(settings: BoardSettings, job: Job, messageId: string): Promise<void> {
    await this.telegram(settings, 'editMessageText', {
      chat_id: settings.channel,
      message_id: Number(messageId),
      parse_mode: 'HTML',
      text: `<s>${escape(job.title)}</s>\n\nThis position is closed.`,
    });
  }

  private async telegram(settings: BoardSettings, method: string, data: object): Promise<any> {
    const token = unseal(settings.token);
    if (!token || !settings.channel) throw new BoardError('Enter the bot token and the channel again');
    const ask = () =>
      axios.request({
        method: 'POST',
        url: `https://api.telegram.org/bot${token}/${method}`,
        data,
        timeout: TIMEOUT,
      });
    // Questions change nothing, so they may be repeated. Sending twice could post a job twice.
    const question = method.startsWith('get');
    try {
      const answer = await ask().catch((error) => {
        if (!question || error.response) throw error;
        return ask();
      });
      return answer.data.result;
    } catch (error) {
      if (question && !error.response) {
        this.logger.warn(`Telegram did not answer: ${error.code}`);
        throw new BoardError('Telegram did not answer. Please try again.', true);
      }
      const said: string = error.response?.data?.description || '';
      if (/message is not modified/.test(said)) return {};
      if (error.response?.status === 401 || error.response?.status === 404) {
        throw new BoardError('Telegram does not know this bot token');
      }
      throw this.failure('Telegram', error, said.replace(/^Bad Request: /, ''));
    }
  }

  // ---- Google -------------------------------------------------------------------------

  /** Without a key Google still finds the jobs, through the sitemap, just later. */
  get googleIsTold(): boolean {
    return !!process.env.GOOGLE_INDEXING_KEY_FILE;
  }

  async tellGoogle(url: string, type: 'URL_UPDATED' | 'URL_DELETED'): Promise<void> {
    try {
      await axios.request({
        method: 'POST',
        url: 'https://indexing.googleapis.com/v3/urlNotifications:publish',
        headers: { Authorization: `Bearer ${await this.googleAccess()}` },
        data: { url, type },
        timeout: TIMEOUT,
      });
    } catch (error) {
      if (error instanceof BoardError) throw error;
      throw this.failure('Google', error, error.response?.data?.error?.message);
    }
  }

  private async googleAccess(): Promise<string> {
    if (this.googleToken && this.googleToken.until > Date.now()) return this.googleToken.value;
    let key: { client_email: string; private_key: string };
    try {
      key = JSON.parse(readFileSync(process.env.GOOGLE_INDEXING_KEY_FILE, 'utf8'));
    } catch {
      throw new BoardError('The server cannot read the file named in GOOGLE_INDEXING_KEY_FILE');
    }
    const assertion = this.jwt.sign(
      { scope: 'https://www.googleapis.com/auth/indexing' },
      {
        algorithm: 'RS256',
        privateKey: key.private_key,
        issuer: key.client_email,
        audience: 'https://oauth2.googleapis.com/token',
        expiresIn: '1h',
      },
    );
    const { data } = await axios.request({
      method: 'POST',
      url: 'https://oauth2.googleapis.com/token',
      data: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      timeout: TIMEOUT,
    });
    this.googleToken = { value: data.access_token, until: Date.now() + 50 * 60000 };
    return data.access_token;
  }

  private failure(name: string, error: any, said?: string): BoardError {
    const status = error.response?.status;
    this.logger.warn(`${name} answered ${status || error.code}: ${said || 'no reason given'}`);
    if (!status) {
      return new BoardError(`${name} did not answer. Check there whether the job appeared before you try again.`);
    }
    return new BoardError(`${name} refused: ${said || `error ${status}`}`, status === 429 || status >= 500);
  }
}
