import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { ConnectionsService } from './connections.service';

const API = 'https://api.zoom.us/v2';
const TIMEOUT = 15000;

export interface ZoomMeeting {
  title: string;
  start: Date;
  durationMinutes: number;
  timezone: string;
}

/** Meetings through a Zoom server-to-server app, owned by the user who created that app. */
@Injectable()
export class ZoomService {
  constructor(private readonly connections: ConnectionsService) {}

  async create(tenantId: string, meeting: ZoomMeeting) {
    const { data } = await this.call(tenantId, 'POST', '/users/me/meetings', {
      ...this.body(meeting),
      type: 2, // scheduled
      settings: { join_before_host: false, waiting_room: true },
    });
    return { id: String(data.id), joinUrl: data.join_url as string, passcode: data.password as string };
  }

  async update(tenantId: string, id: string, meeting: ZoomMeeting): Promise<void> {
    await this.call(tenantId, 'PATCH', `/meetings/${id}`, this.body(meeting));
  }

  async remove(tenantId: string, id: string): Promise<void> {
    await this.call(tenantId, 'DELETE', `/meetings/${id}`).catch((error) => {
      if (error.response?.status !== 404) throw error;
    });
  }

  /** Asks Zoom for a token, which fails when the stored details are wrong. */
  async test(tenantId: string): Promise<void> {
    await this.token(tenantId);
  }

  private body({ title, start, durationMinutes, timezone }: ZoomMeeting) {
    return {
      topic: title,
      start_time: start.toISOString().replace(/\.\d+Z$/, 'Z'),
      duration: durationMinutes,
      timezone,
    };
  }

  private async call(tenantId: string, method: 'POST' | 'PATCH' | 'DELETE', path: string, data?: object) {
    return axios.request({
      method,
      url: API + path,
      data,
      headers: { Authorization: `Bearer ${await this.token(tenantId)}` },
      timeout: TIMEOUT,
    });
  }

  private async token(tenantId: string): Promise<string> {
    const zoom = await this.connections.zoom(tenantId);
    if (!zoom) throw new Error('Zoom is not connected.');
    const { data } = await axios.request({
      method: 'POST',
      url: 'https://zoom.us/oauth/token',
      params: { grant_type: 'account_credentials', account_id: zoom.accountId },
      auth: { username: zoom.clientId, password: zoom.clientSecret },
      timeout: TIMEOUT,
    });
    return data.access_token;
  }
}
