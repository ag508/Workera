import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import axios from 'axios';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { ConnectionsService } from './connections.service';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const TIMEOUT = 15000;

export interface CalendarEvent {
  title: string;
  description: string;
  start: Date;
  durationMinutes: number;
  timezone: string;
  location?: string;
  attendees: string[];
}

/** Puts interviews in the calendar of whoever connected it, with a Meet link when asked for. */
@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);

  constructor(
    private readonly connections: ConnectionsService,
    private readonly jwt: JwtService,
  ) {}

  // ---- Connecting -------------------------------------------------------------------

  async authorizationUrl(user: AuthUser): Promise<string> {
    const { clientId } = await this.app(user.tenantId);
    // Names the person who started, so nobody else's sign-in can finish it.
    const state = this.jwt.sign({ userId: user.userId }, { secret: this.stateSecret, expiresIn: '10m' });
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: this.redirectUri,
      scope: SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  async complete(user: AuthUser, code: string, state: string): Promise<void> {
    try {
      const { userId } = this.jwt.verify(state, { secret: this.stateSecret });
      if (userId !== user.userId) throw new Error('started by someone else');
    } catch {
      throw new ForbiddenException('This request has expired. Please connect again.');
    }
    const { client_id, client_secret } = await this.app(user.tenantId);
    const tokens = await this.requestToken({
      client_id,
      client_secret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirectUri,
    }).catch(() => {
      throw new BadRequestException('Google did not accept the connection. Please try again.');
    });
    if (!tokens.refreshToken) {
      throw new BadRequestException('Google did not grant lasting access. Please connect again.');
    }
    const { data } = await axios.request({
      url: EVENTS_URL,
      params: { maxResults: 1, fields: 'summary' },
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
      timeout: TIMEOUT,
    });
    await this.connections.saveGoogleTokens(user.tenantId, { ...tokens, account: data.summary });
  }

  async isConnected(tenantId: string): Promise<boolean> {
    return !!(await this.connections.google(tenantId)).refreshToken;
  }

  // ---- Events -------------------------------------------------------------------------

  async create(tenantId: string, event: CalendarEvent, withMeet: boolean) {
    const { data } = await this.call(tenantId, 'POST', '', {
      ...this.body(event),
      ...(withMeet && {
        conferenceData: {
          createRequest: {
            requestId: `workeon-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      }),
    });
    return { id: data.id as string, meetLink: data.hangoutLink as string | undefined };
  }

  async update(tenantId: string, id: string, event: CalendarEvent): Promise<void> {
    await this.call(tenantId, 'PATCH', id, this.body(event));
  }

  async remove(tenantId: string, id: string): Promise<void> {
    await this.call(tenantId, 'DELETE', id).catch((error) => {
      // Someone already deleted it by hand.
      if (![404, 410].includes(error.response?.status)) throw error;
    });
  }

  private body(event: CalendarEvent) {
    const at = (date: Date) => ({ dateTime: date.toISOString(), timeZone: event.timezone });
    return {
      summary: event.title,
      description: event.description,
      location: event.location,
      start: at(event.start),
      end: at(new Date(event.start.getTime() + event.durationMinutes * 60000)),
      attendees: [...new Set(event.attendees)].map((email) => ({ email })),
      guestsCanSeeOtherGuests: false,
    };
  }

  private async call(tenantId: string, method: 'POST' | 'PATCH' | 'DELETE', id: string, data?: object) {
    return axios.request({
      method,
      url: id ? `${EVENTS_URL}/${encodeURIComponent(id)}` : EVENTS_URL,
      // Workeon writes to the candidate itself; Google should not send a second invitation.
      params: { conferenceDataVersion: 1, sendUpdates: 'none' },
      headers: { Authorization: `Bearer ${await this.accessToken(tenantId)}` },
      data,
      timeout: TIMEOUT,
    });
  }

  // ---- Tokens ---------------------------------------------------------------------------

  private async accessToken(tenantId: string): Promise<string> {
    const google = await this.connections.google(tenantId);
    if (!google.refreshToken) throw new Error('Google Calendar is not connected.');
    if (google.accessToken && new Date(google.expiresAt).getTime() > Date.now() + 60000) {
      return google.accessToken;
    }
    try {
      const fresh = await this.requestToken({
        client_id: google.clientId,
        client_secret: google.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: google.refreshToken,
      });
      await this.connections.saveGoogleTokens(tenantId, fresh);
      return fresh.accessToken;
    } catch (error) {
      this.logger.warn(`Google token refresh failed: ${error.message}`);
      if (error.response?.data?.error === 'invalid_grant') {
        // Access was withdrawn. Show it as disconnected instead of failing every time.
        await this.connections.saveGoogleTokens(tenantId, {
          accessToken: undefined,
          refreshToken: undefined,
        });
      }
      throw new Error('Google Calendar needs to be connected again.');
    }
  }

  private async requestToken(params: Record<string, string>) {
    const { client_id, client_secret, ...rest } = params;
    const { data } = await axios.request({
      method: 'POST',
      url: TOKEN_URL,
      data: new URLSearchParams({ client_id, client_secret, ...rest }).toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: TIMEOUT,
    });
    return {
      accessToken: data.access_token as string,
      expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
      ...(data.refresh_token && { refreshToken: data.refresh_token as string }),
    };
  }

  private async app(tenantId: string) {
    const { clientId, clientSecret } = await this.connections.google(tenantId);
    if (!clientId || !clientSecret) {
      throw new BadRequestException('Enter the Google client ID and secret first');
    }
    return { clientId, client_id: clientId, client_secret: clientSecret };
  }

  /** A page of the app, so the person finishing is the one signed in there. */
  private get redirectUri(): string {
    return `${process.env.FRONTEND_URL || 'http://localhost:3000'}/oauth/google`;
  }

  private get stateSecret(): string {
    return `${process.env.JWT_SECRET || 'dev'}:google-oauth`;
  }
}
