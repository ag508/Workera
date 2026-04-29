import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { randomUUID } from 'crypto';

export type VideoPlatform = 'zoom' | 'teams' | 'webex' | 'google_meet' | 'in_person';

export interface CreateMeetingInput {
  platform: VideoPlatform;
  title: string;
  startISO: string;
  durationMinutes: number;
  hostEmail?: string;
  attendeeEmails?: string[];
  description?: string;
  tenantId: string;
}

export interface CreatedMeeting {
  platform: VideoPlatform;
  meetingId: string;
  joinUrl: string;
  hostUrl?: string;
  passcode?: string;
  metadata?: Record<string, any>;
  provider: 'real' | 'mock';
}

/**
 * Thin adapter over Zoom / Microsoft Teams / Webex / Google Meet.
 *
 * Real integration kicks in when tenant-level credentials are available via
 * env vars (ZOOM_ACCOUNT_ID / ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET, TEAMS_*,
 * WEBEX_ACCESS_TOKEN). Otherwise we return a deterministic mock URL that the
 * recruiter can replace when wiring up OAuth.
 */
@Injectable()
export class VideoMeetingService {
  private readonly logger = new Logger(VideoMeetingService.name);

  async createMeeting(input: CreateMeetingInput): Promise<CreatedMeeting> {
    switch (input.platform) {
      case 'zoom':
        return this.createZoomMeeting(input);
      case 'teams':
        return this.createTeamsMeeting(input);
      case 'webex':
        return this.createWebexMeeting(input);
      case 'google_meet':
        return this.createGoogleMeetMeeting(input);
      case 'in_person':
      default:
        return {
          platform: 'in_person',
          meetingId: `in-person-${randomUUID().slice(0, 8)}`,
          joinUrl: '',
          provider: 'mock',
        };
    }
  }

  private async createZoomMeeting(input: CreateMeetingInput): Promise<CreatedMeeting> {
    const accountId = process.env.ZOOM_ACCOUNT_ID;
    const clientId = process.env.ZOOM_CLIENT_ID;
    const clientSecret = process.env.ZOOM_CLIENT_SECRET;

    if (!accountId || !clientId || !clientSecret) {
      return this.mockMeeting('zoom', input);
    }

    try {
      // Zoom S2S OAuth
      const tokenRes = await axios.post(
        'https://zoom.us/oauth/token',
        null,
        {
          params: { grant_type: 'account_credentials', account_id: accountId },
          auth: { username: clientId, password: clientSecret },
          timeout: 15000,
        },
      );
      const token = tokenRes.data.access_token;

      const res = await axios.post(
        'https://api.zoom.us/v2/users/me/meetings',
        {
          topic: input.title,
          type: 2, // scheduled
          start_time: input.startISO,
          duration: input.durationMinutes,
          timezone: 'UTC',
          settings: {
            join_before_host: true,
            waiting_room: false,
            meeting_authentication: false,
          },
          agenda: input.description,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 15000,
        },
      );

      return {
        platform: 'zoom',
        meetingId: String(res.data.id),
        joinUrl: res.data.join_url,
        hostUrl: res.data.start_url,
        passcode: res.data.password,
        metadata: { uuid: res.data.uuid },
        provider: 'real',
      };
    } catch (err) {
      this.logger.warn(`Zoom meeting creation failed, using mock: ${(err as Error).message}`);
      return this.mockMeeting('zoom', input);
    }
  }

  private async createTeamsMeeting(input: CreateMeetingInput): Promise<CreatedMeeting> {
    // Microsoft Graph API: POST /me/onlineMeetings
    // Requires an AAD access token with OnlineMeetings.ReadWrite.
    const token = process.env.TEAMS_ACCESS_TOKEN;
    if (!token) return this.mockMeeting('teams', input);

    try {
      const startUTC = new Date(input.startISO);
      const endUTC = new Date(startUTC.getTime() + input.durationMinutes * 60_000);
      const res = await axios.post(
        'https://graph.microsoft.com/v1.0/me/onlineMeetings',
        {
          startDateTime: startUTC.toISOString(),
          endDateTime: endUTC.toISOString(),
          subject: input.title,
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 },
      );
      return {
        platform: 'teams',
        meetingId: res.data.id,
        joinUrl: res.data.joinWebUrl,
        metadata: { threadId: res.data.chatInfo?.threadId },
        provider: 'real',
      };
    } catch (err) {
      this.logger.warn(`Teams meeting creation failed, using mock: ${(err as Error).message}`);
      return this.mockMeeting('teams', input);
    }
  }

  private async createWebexMeeting(input: CreateMeetingInput): Promise<CreatedMeeting> {
    const token = process.env.WEBEX_ACCESS_TOKEN;
    if (!token) return this.mockMeeting('webex', input);

    try {
      const endISO = new Date(
        new Date(input.startISO).getTime() + input.durationMinutes * 60_000,
      ).toISOString();
      const res = await axios.post(
        'https://webexapis.com/v1/meetings',
        {
          title: input.title,
          start: input.startISO,
          end: endISO,
          enabledAutoRecordMeeting: false,
          allowAnyUserToBeCoHost: true,
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 },
      );
      return {
        platform: 'webex',
        meetingId: res.data.id,
        joinUrl: res.data.webLink,
        passcode: res.data.password,
        metadata: { meetingNumber: res.data.meetingNumber },
        provider: 'real',
      };
    } catch (err) {
      this.logger.warn(`Webex meeting creation failed, using mock: ${(err as Error).message}`);
      return this.mockMeeting('webex', input);
    }
  }

  private async createGoogleMeetMeeting(input: CreateMeetingInput): Promise<CreatedMeeting> {
    // Google Meet links are created as part of a Google Calendar event with
    // conferenceData. The calendar side is handled by GoogleCalendarService;
    // here we just return a placeholder with enough info for the calendar step
    // to attach the real link and overwrite us.
    return this.mockMeeting('google_meet', input);
  }

  private mockMeeting(platform: VideoPlatform, _input: CreateMeetingInput): CreatedMeeting {
    const id = randomUUID().slice(0, 12);
    const joinUrl =
      platform === 'zoom'
        ? `https://zoom.us/j/${id.replace(/\D/g, '').padEnd(10, '1')}`
        : platform === 'teams'
          ? `https://teams.microsoft.com/l/meetup-join/${id}`
          : platform === 'webex'
            ? `https://company.webex.com/meet/${id}`
            : platform === 'google_meet'
              ? `https://meet.google.com/${id.replace(/-/g, '').slice(0, 12)}`
              : '';
    return {
      platform,
      meetingId: id,
      joinUrl,
      provider: 'mock',
    };
  }
}
