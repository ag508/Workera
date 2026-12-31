import { lookup } from 'dns/promises';
import { isIP } from 'net';
import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { convert } from 'html-to-text';
import { ImapFlow } from 'imapflow';
import { AddressObject, ParsedMail, simpleParser } from 'mailparser';
import { Repository } from 'typeorm';
import { seal, unseal } from '../common/secrets';
import { Job, JobStatus } from '../database/entities/job.entity';
import { readReference } from '../email/answers';
import { MessagesService } from '../messages/messages.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { answerText } from './answer-text';
import { boardByMail } from './boards';
import { InboundService } from './inbound.service';
import { JobBoardSettingsService, MailboxSettings } from './settings.service';

const MAX_MESSAGE = 20 * 1024 * 1024;
const MAX_TRIES = 3;
const PER_CHECK = 50;
const RESUME = /\.(pdf|docx?|txt|rtf|odt)$/i;
const AUTOMATIC = /no-?reply|do-?not-?reply|notification|mailer|alerts?@|jobs?@|careers?@/i;

const addresses = (field?: AddressObject | AddressObject[]) =>
  [field].flat().flatMap((f) => f?.value || []).map((v) => ({ name: v.name, address: (v.address || '').toLowerCase() }));
const plain = (text = '') => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim()} `;

/** Turns emails into applications, and answers to our own emails into messages. Reads only; nothing in the mailbox changes. */
@Injectable()
export class MailboxService implements OnModuleInit {
  private readonly logger = new Logger(MailboxService.name);
  private readonly busy = new Set<string>();

  constructor(
    @InjectRepository(Job) private readonly jobs: Repository<Job>,
    private readonly settings: JobBoardSettingsService,
    private readonly inbound: InboundService,
    private readonly messages: MessagesService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.scheduler.every(5, 'Mailboxes', async () => {
      for (const { id } of await this.settings.withMailbox()) await this.check(id);
    });
  }

  async status(tenantId: string) {
    const { mailbox } = await this.settings.get(tenantId);
    if (!mailbox) return null;
    const { on, host, user, checkedAt, error } = mailbox;
    return { on, host, user, checkedAt: checkedAt || null, error: error || null };
  }

  /** Only messages that arrive from now on are read, so nobody is written to about an old application. */
  async connect(tenantId: string, { host, user, password }: { host: string; user: string; password: string }) {
    const mailbox: MailboxSettings = { on: true, host: host.trim(), user: user.trim(), password: seal(password) };
    try {
      await this.open(mailbox, async (client) => {
        const box = client.mailbox && (client.mailbox as { uidNext: number; uidValidity: bigint });
        if (!box) throw new Error('No inbox');
        mailbox.validity = String(box.uidValidity);
        mailbox.lastUid = box.uidNext - 1;
      });
    } catch (error) {
      throw new BadRequestException(this.reason(error));
    }
    mailbox.checkedAt = new Date().toISOString();
    await this.settings.change(tenantId, (s) => {
      s.mailbox = mailbox;
    });
    return this.status(tenantId);
  }

  async disconnect(tenantId: string) {
    await this.settings.change(tenantId, (s) => {
      delete s.mailbox;
    });
  }

  /** Reads what is new. Another server doing the same is harmless: each message is taken in once. */
  async check(tenantId: string) {
    const { mailbox } = await this.settings.get(tenantId);
    if (!mailbox?.on || this.busy.has(tenantId)) return this.status(tenantId);
    this.busy.add(tenantId);
    let { lastUid = 0, validity, stuck } = mailbox;
    try {
      await this.open(mailbox, async (client) => {
        const box = client.mailbox as { uidNext: number; uidValidity: bigint };
        if (String(box.uidValidity) !== validity) {
          // The server renumbered its messages; start from now rather than reading all again.
          validity = String(box.uidValidity);
          lastUid = box.uidNext - 1;
          return;
        }
        const found = (await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })) || [];
        const jobs = await this.jobs.findBy({ tenantId, status: JobStatus.POSTED });
        for (const uid of found.filter((u) => u > lastUid).sort((a, b) => a - b).slice(0, PER_CHECK)) {
          const info = await client.fetchOne(String(uid), { size: true }, { uid: true });
          const message = info && info.size <= MAX_MESSAGE && (await client.fetchOne(String(uid), { source: true }, { uid: true }));
          if (message && message.source) {
            try {
              await this.take(tenantId, await simpleParser(message.source), jobs, `${validity}:${uid}`, mailbox.user);
            } catch (error) {
              // It may work later, but one email must not hold up all that follow.
              stuck = { uid, tries: stuck?.uid === uid ? stuck.tries + 1 : 1 };
              if (stuck.tries < MAX_TRIES) throw error;
              this.logger.error(`Mailbox of company ${tenantId}: skipped email ${uid}: ${error.message}`);
            }
          }
          lastUid = uid;
        }
      });
      await this.settings.setMailbox(tenantId, { lastUid, validity, stuck, checkedAt: new Date().toISOString(), error: null });
    } catch (error) {
      this.logger.warn(`Mailbox of company ${tenantId}: ${error.message}`);
      await this.settings.setMailbox(tenantId, { lastUid, validity, stuck, checkedAt: new Date().toISOString(), error: this.reason(error) });
    } finally {
      this.busy.delete(tenantId);
    }
    return this.status(tenantId);
  }

  async take(tenantId: string, mail: ParsedMail, jobs: Job[], fallbackId: string, mailbox: string) {
    const [sender] = addresses(mail.from);
    const header = (name: string) => String(mail.headers.get(name) || '');
    // Our own emails, when they are sent from the same mailbox.
    if (/^work(era|eon)/i.test(header('x-mailer'))) return;

    // With an attachment, the parser leaves out the text of an email that is only HTML.
    if (!mail.text && mail.html) {
      // A quoted email can bring its own page along, which would be taken for the whole.
      const content = mail.html.replace(/<head\b[\s\S]*?<\/head>|<\/?(html|body)\b[^>]*>/gi, '');
      mail.text = convert(content, { wordwrap: false, limits: { maxDepth: 200 }, selectors: [{ selector: 'img', format: 'skip' }, { selector: 'a', options: { ignoreHref: true } }] });
    }

    // The email that was answered comes last.
    const about = readReference([mail.references, mail.inReplyTo].flat().filter(Boolean).join(' '));
    if (about) {
      // Out-of-office notes and failed deliveries are not answers.
      const automatic = !/^(no)?$/i.test(header('auto-submitted')) || /^(bulk|junk|auto_reply)$/i.test(header('precedence')) || !!header('x-autoreply');
      if (automatic || !sender?.address) return;
      const names = mail.attachments.filter((a) => a.filename && !a.related).map((a) => a.filename);
      const files = names.length && `[Attached: ${names.join(', ')}. Open the email in ${mailbox} to see ${names.length === 1 ? 'it' : 'them'}.]`;
      const content = [answerText(mail.text), files].filter(Boolean).join('\n\n');
      if (!content) return;
      await this.messages.receiveEmail(tenantId, {
        about,
        from: sender.address,
        subject: mail.subject || '',
        content,
        emailId: (mail.messageId || fallbackId).slice(0, 500),
        mailbox,
      });
      return;
    }

    const board = boardByMail(sender?.address);
    const file = mail.attachments.find((a) => RESUME.test(a.filename || ''));
    const job = this.findJob(mail, jobs);
    // Other mail in the same inbox is none of our business.
    if (!file || !(board || job)) return;

    // Boards write from their own address; the applicant's is then in the reply-to or the resume.
    const [writer] = [...addresses(mail.replyTo), sender].filter(
      (a) => a?.address && !boardByMail(a.address) && !AUTOMATIC.test(a.address),
    );
    await this.inbound.receive(tenantId, {
      board: board?.id || 'email',
      externalId: `mail:${mail.messageId || fallbackId}`,
      jobId: job?.id,
      subject: mail.subject,
      person: writer ? { name: writer.name, email: writer.address } : {},
      coverLetter: mail.text?.trim(),
      resume: { fileName: file.filename, contentBase64: file.content.toString('base64') },
    });
  }

  /** By the job's own address (jobs+1a2b3c4d@...), else by its title. Two jobs that fit equally count as none. */
  private findJob(mail: ParsedMail, jobs: Job[]): Job | undefined {
    const tags = [...addresses(mail.to), ...addresses(mail.cc)].map((a) => a.address.match(/\+([0-9a-f]{8})@/)?.[1]);
    const direct = jobs.find((j) => tags.includes(j.id.slice(0, 8)));
    if (direct) return direct;
    for (const text of [plain(mail.subject), plain(mail.text)]) {
      const fitting = jobs.filter((j) => text.includes(plain(j.title)));
      const longest = Math.max(...fitting.map((j) => j.title.length));
      const best = fitting.filter((j) => j.title.length === longest);
      if (best.length) return best.length === 1 ? best[0] : undefined;
    }
    return undefined;
  }

  private async open(mailbox: MailboxSettings, work: (client: ImapFlow) => Promise<void>) {
    const client = new ImapFlow({
      // Connects to the very address that was checked, while the certificate must fit the name.
      host: await this.publicAddress(mailbox.host),
      servername: isIP(mailbox.host) ? undefined : mailbox.host,
      port: 993,
      secure: true,
      auth: { user: mailbox.user, pass: unseal(mailbox.password) },
      logger: false,
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 60000,
    });
    // A dropped connection is also reported here, and would otherwise end the process.
    client.on('error', () => undefined);
    await client.connect();
    try {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true });
      try {
        await work(client);
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => client.close());
    }
  }

  /** The address is typed in by a customer, so it must not lead into the server's own network. */
  private async publicAddress(host: string): Promise<string> {
    const all = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    const inside = /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|::$|f[cd]|fe80|::ffff:)/i;
    if (!all.length || all.some(({ address }) => inside.test(address))) {
      throw Object.assign(new Error('Not a public address'), { code: 'ENOTFOUND' });
    }
    return all[0].address;
  }

  private reason(error: any): string {
    if (error.authenticationFailed) {
      return 'The mailbox did not accept the user name and password. Gmail and Outlook need an app password.';
    }
    if (['ENOTFOUND', 'EAI_AGAIN'].includes(error.code)) return 'There is no mail server at this address';
    return 'The mail server did not answer as expected. Check its address; it must offer IMAP on port 993.';
  }
}
