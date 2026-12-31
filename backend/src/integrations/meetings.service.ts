import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Interview } from '../database/entities/interview.entity';
import { CalendarEvent, GoogleCalendarService } from './google-calendar.service';
import { ZoomService } from './zoom.service';
import { PRODUCT } from '../common/brand';

export type VideoPlatform = 'zoom' | 'google_meet' | 'teams' | 'webex' | 'in_person';

/**
 * Keeps the video call and calendar entry of an interview in step with it.
 * Other companies' services may fail, so nothing here throws: the interview
 * stands, and the returned warning says what a person still has to do.
 */
@Injectable()
export class MeetingsService {
  private readonly logger = new Logger(MeetingsService.name);

  constructor(
    @InjectRepository(Interview) private readonly interviews: Repository<Interview>,
    private readonly google: GoogleCalendarService,
    private readonly zoom: ZoomService,
  ) {}

  /** Creates what the interview asks for and stores the link on it. */
  async arrange(interview: Interview): Promise<string | undefined> {
    const { tenantId, videoPlatform } = interview;
    const warnings: string[] = [];
    const needsLink = !interview.meetingLink && !!videoPlatform && videoPlatform !== 'in_person';

    if (needsLink && videoPlatform === 'zoom') {
      const meeting = await this.attempt('Zoom could not create the meeting.', warnings, () =>
        this.zoom.create(tenantId, this.meeting(interview)),
      );
      if (meeting) {
        interview.meetingLink = meeting.joinUrl;
        interview.videoMeetingId = meeting.id;
        interview.videoMetadata = { passcode: meeting.passcode };
      }
    } else if (needsLink && videoPlatform !== 'google_meet') {
      warnings.push(`${PRODUCT} cannot create this kind of meeting.`);
    }

    const wantsMeet = needsLink && videoPlatform === 'google_meet';
    if (wantsMeet || (await this.google.isConnected(tenantId))) {
      const event = await this.attempt('Google Calendar could not add the interview.', warnings, () =>
        this.google.create(tenantId, this.event(interview), wantsMeet),
      );
      if (event) {
        interview.googleEventId = event.id;
        if (wantsMeet) interview.meetingLink = event.meetLink;
      }
    }
    await this.store(interview);
    if (needsLink && !interview.meetingLink) warnings.push('Add a meeting link before the interview.');
    return warnings.join(' ') || undefined;
  }

  /** After a new time, place or link. */
  async update(interview: Interview): Promise<string | undefined> {
    const { tenantId, videoMeetingId, googleEventId } = interview;
    const warnings: string[] = [];
    if (videoMeetingId) {
      await this.attempt('Zoom still has the old time.', warnings, () =>
        this.zoom.update(tenantId, videoMeetingId, this.meeting(interview)),
      );
    }
    if (googleEventId) {
      await this.attempt('Google Calendar still has the old details.', warnings, () =>
        this.google.update(tenantId, googleEventId, this.event(interview)),
      );
    }
    return warnings.join(' ') || undefined;
  }

  async cancel(interview: Interview): Promise<string | undefined> {
    const { tenantId, videoMeetingId, googleEventId } = interview;
    const warnings: string[] = [];
    if (videoMeetingId) {
      await this.attempt('The Zoom meeting could not be removed.', warnings, () =>
        this.zoom.remove(tenantId, videoMeetingId),
      );
    }
    if (googleEventId) {
      await this.attempt('The Google Calendar entry could not be removed.', warnings, () =>
        this.google.remove(tenantId, googleEventId),
      );
    }
    return warnings.join(' ') || undefined;
  }

  private async attempt<T>(failure: string, warnings: string[], work: () => Promise<T>) {
    try {
      return await work();
    } catch (error) {
      const known = /not connected|connected again/.test(error.message);
      this.logger.warn(`${failure} ${error.message}`);
      warnings.push(known ? error.message : failure);
      return undefined;
    }
  }

  private store({ id, meetingLink, videoMeetingId, videoMetadata, googleEventId }: Interview) {
    return this.interviews.update(id, { meetingLink, videoMeetingId, videoMetadata, googleEventId });
  }

  private meeting({ title, scheduledAt: start, durationMinutes, timezone }: Interview) {
    return { title, start, durationMinutes, timezone: timezone || 'UTC' };
  }

  /** Attendees can read the event, so the team's notes stay out of it. */
  private event(interview: Interview): CalendarEvent {
    const { candidate } = interview.application;
    return {
      ...this.meeting(interview),
      title: `${interview.title}: ${candidate.firstName} ${candidate.lastName}`,
      description: interview.meetingLink ? `Join: ${interview.meetingLink}` : '',
      location: interview.location || interview.meetingLink,
      attendees: [candidate.email, interview.interviewer?.email].filter(Boolean),
    };
  }
}
