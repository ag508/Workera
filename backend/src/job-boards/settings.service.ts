import { randomBytes } from 'crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Tenant } from '../database/entities/tenant.entity';

export interface BoardSettings {
  on?: boolean;
  /** Chosen by itself when a job is published. */
  auto?: boolean;
  /** Encrypted. */
  token?: string;
  channel?: string;
  companyId?: string;
  /** When the feed was last fetched. */
  openedAt?: string;
}

export interface MailboxSettings {
  on: boolean;
  host: string;
  user: string;
  /** Encrypted. */
  password: string;
  /** Up to where the mailbox was read. */
  validity?: string;
  lastUid?: number;
  /** An email that could not be taken in, and how often that was tried. */
  stuck?: { uid: number; tries: number };
  checkedAt?: string;
  error?: string | null;
}

export interface JobBoardSettings {
  /** Used for jobs whose location names no country. */
  country?: string;
  /** Part of the address boards send applications to, so that nobody can guess it. */
  key?: string;
  boards?: Record<string, BoardSettings>;
  mailbox?: MailboxSettings;
}

/** What a company set up for job boards. Kept beside its other settings. */
@Injectable()
export class JobBoardSettingsService {
  constructor(private readonly dataSource: DataSource) {}

  async get(tenantId: string): Promise<JobBoardSettings> {
    const tenant = await this.dataSource.manager.findOneBy(Tenant, { id: tenantId });
    return (tenant?.settings as any)?.jobBoards || {};
  }

  /** Settings are one JSON column, so writers take turns. */
  async change(tenantId: string, change: (current: JobBoardSettings) => void): Promise<JobBoardSettings> {
    return this.dataSource.transaction(async (manager) => {
      const tenant = await manager.findOne(Tenant, {
        where: { id: tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!tenant) throw new NotFoundException('Company not found');
      const jobBoards: JobBoardSettings = structuredClone((tenant.settings as any)?.jobBoards || {});
      jobBoards.key ||= randomBytes(24).toString('hex');
      change(jobBoards);
      await manager.update(Tenant, tenantId, { settings: { ...tenant.settings, jobBoards } as any });
      return jobBoards;
    });
  }

  setBoard(tenantId: string, board: string, values: BoardSettings) {
    return this.change(tenantId, (s) => {
      s.boards = { ...s.boards, [board]: { ...s.boards?.[board], ...values } };
    });
  }

  setMailbox(tenantId: string, values: Partial<MailboxSettings>) {
    return this.change(tenantId, (s) => {
      if (s.mailbox) s.mailbox = { ...s.mailbox, ...values };
    });
  }

  byKey(key: string): Promise<Tenant | null> {
    return this.dataSource.manager
      .createQueryBuilder(Tenant, 'tenant')
      .where(`tenant.settings::jsonb #>> '{jobBoards,key}' = :key`, { key })
      .andWhere('tenant.isActive = true')
      .getOne();
  }

  withMailbox(): Promise<Tenant[]> {
    return this.dataSource.manager
      .createQueryBuilder(Tenant, 'tenant')
      .where(`tenant.settings::jsonb #>> '{jobBoards,mailbox,on}' = 'true'`)
      .andWhere('tenant.isActive = true')
      .getMany();
  }
}
