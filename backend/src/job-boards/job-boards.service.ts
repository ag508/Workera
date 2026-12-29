import { createHash } from 'crypto';
import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, LessThan, Repository } from 'typeorm';
import { seal } from '../common/secrets';
import { Job, JobStatus } from '../database/entities/job.entity';
import { JobPosting, PostingStatus } from '../database/entities/job-posting.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { SchedulerService } from '../scheduler/scheduler.service';
import { Board, boardById, BOARDS, isOffered } from './boards';
import { asHtml, commonFeed, linkedInFeed } from './feed';
import { BoardError, PublishersService, Sent } from './publishers.service';
import { BoardSettings, JobBoardSettings, JobBoardSettingsService } from './settings.service';

const MAX_ATTEMPTS = 6;
/** In place of the content's hash while a posting is being taken down. */
const REMOVING = 'removing';
const STUCK_AFTER_MS = 5 * 60000;
const OPENED_EVERY_MS = 10 * 60000;

const siteUrl = () => process.env.FRONTEND_URL || 'http://localhost:3000';
export const apiUrl = () => process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 3001}`;
const isLocal = (url: string) => /\/\/(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(url);

/**
 * Keeps job boards in step with jobs. `sync` compares where a job should be with
 * where it is and does what is missing, so it can run after any change, again
 * after a failure, and once a minute for changes made elsewhere, such as a
 * position that was filled.
 */
@Injectable()
export class JobBoardsService implements OnModuleInit {
  private readonly logger = new Logger(JobBoardsService.name);

  constructor(
    @InjectRepository(JobPosting) private readonly postings: Repository<JobPosting>,
    @InjectRepository(Job) private readonly jobs: Repository<Job>,
    private readonly dataSource: DataSource,
    private readonly settings: JobBoardSettingsService,
    private readonly publishers: PublishersService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit() {
    this.scheduler.every(1, 'Job boards', () => this.tick());
  }

  // ---- Setting up ---------------------------------------------------------------------

  async overview(tenantId: string) {
    const [settings, tenant] = await Promise.all([
      this.settings.get(tenantId),
      this.dataSource.manager.findOneByOrFail(Tenant, { id: tenantId }),
    ]);
    return {
      country: settings.country || null,
      /** Boards on the internet cannot fetch anything from a computer at home. */
      reachable: !isLocal(siteUrl()) && !isLocal(apiUrl()),
      boards: BOARDS.filter((b) => isOffered(b, tenant.domain)).map(({ mail: _mail, onlyFor: _onlyFor, ...board }) => {
        const own = settings.boards?.[board.id] || {};
        return {
          ...board,
          on: !!own.on,
          auto: !!own.on && own.auto !== false,
          channel: own.channel || null,
          companyId: own.companyId || null,
          hasToken: !!own.token,
          feedUrl: board.via === 'feed' ? `${apiUrl()}/integrations/jobs/feed/${tenant.domain}/${board.id}` : null,
          openedAt: own.openedAt || null,
          told: board.id === 'google' ? this.publishers.googleIsTold : null,
        };
      }),
    };
  }

  async setBoard(
    tenantId: string,
    id: string,
    { token, ...changes }: { on?: boolean; auto?: boolean; token?: string; channel?: string; companyId?: string },
  ) {
    const board = this.require(id);
    if (!isOffered(board, await this.company(tenantId))) throw new NotFoundException('Job board not found');
    const before = (await this.settings.get(tenantId)).boards?.[id] || {};
    const values: BoardSettings = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    if (token) values.token = seal(token.trim());
    if (values.channel) values.channel = values.channel.trim().replace(/^https?:\/\/t\.me\//, '@');
    if (board.via === 'api' && (values.on || token || values.channel)) {
      try {
        await this.publishers.telegramChannel({ ...before, ...values });
      } catch (error) {
        throw new BadRequestException(error.message);
      }
    }
    await this.settings.setBoard(tenantId, id, values);
    if (values.on !== undefined && !!before.on !== values.on) this.later(() => this.syncCompany(tenantId));
    return this.overview(tenantId);
  }

  async setCountry(tenantId: string, country: string | null) {
    await this.settings.change(tenantId, (s) => {
      s.country = country || undefined;
    });
    return this.overview(tenantId);
  }

  private async company(tenantId: string): Promise<string> {
    return (await this.dataSource.manager.findOneByOrFail(Tenant, { id: tenantId })).domain;
  }

  // ---- One job ------------------------------------------------------------------------

  /** The boards a new job goes to when nobody chose. */
  async automatic(tenantId: string): Promise<string[]> {
    const [{ boards = {} }, company] = await Promise.all([this.settings.get(tenantId), this.company(tenantId)]);
    return BOARDS.filter((b) => isOffered(b, company) && b.via !== 'hand' && boards[b.id]?.on && boards[b.id].auto !== false).map((b) => b.id);
  }

  async forJob(jobId: string, tenantId: string) {
    const job = await this.requireJob(jobId, tenantId);
    const [settings, rows, company] = await Promise.all([
      this.settings.get(tenantId),
      this.postings.findBy({ jobId }),
      this.company(tenantId),
    ]);
    return BOARDS.filter((b) => isOffered(b, company) && settings.boards?.[b.id]?.on).map((board) => {
      const row = rows.find((r) => r.board === board.id);
      return {
        board: board.id,
        name: board.name,
        via: board.via,
        chosen: (job.channels || []).includes(board.id),
        status: (row?.status || null) as PostingStatus | null,
        error: row?.error || null,
        /** It should be gone, but the board did not accept that. */
        stillThere: row?.status === 'failed' && row.hash === REMOVING,
        retryAt: row?.retryAt || null,
        url: row?.url || null,
        updatedAt: row?.updatedAt || null,
        openedAt: settings.boards[board.id].openedAt || null,
      };
    });
  }

  async choose(jobId: string, tenantId: string, channels: string[]) {
    const job = await this.requireJob(jobId, tenantId);
    await this.jobs.update(job.id, { channels: channels.filter((id) => boardById(id)) });
    await this.sync(jobId);
    return this.forJob(jobId, tenantId);
  }

  async retry(jobId: string, tenantId: string) {
    await this.requireJob(jobId, tenantId);
    await this.postings.update({ jobId, status: 'failed' }, { retryAt: new Date(), attempts: 0 });
    await this.sync(jobId);
    return this.forJob(jobId, tenantId);
  }

  // ---- Keeping in step ----------------------------------------------------------------

  /** After a change, without making the person wait for other companies' servers. */
  jobChanged(jobId: string): void {
    this.later(() => this.sync(jobId));
  }

  async sync(jobId: string, leaving = false): Promise<void> {
    const job = await this.jobs.findOneBy({ id: jobId });
    if (!job) return;
    const settings = await this.settings.get(job.tenantId);
    const tenant = await this.dataSource.manager.findOneByOrFail(Tenant, { id: job.tenantId });
    const rows = await this.postings.findBy({ jobId });
    const open = job.status === JobStatus.POSTED && !leaving;
    for (const board of BOARDS) {
      const own = settings.boards?.[board.id];
      const wanted = open && !!own?.on && isOffered(board, tenant.domain) && board.via !== 'hand' && (job.channels || []).includes(board.id);
      const row = rows.find((r) => r.board === board.id);
      if (wanted) await this.put(board, job, row, settings, tenant.domain);
      else if (row && row.status !== 'removed') await this.takeDown(board, job, row, own, tenant.domain);
    }
  }

  async tick(): Promise<void> {
    await this.postings.update(
      { status: 'working', updatedAt: LessThan(new Date(Date.now() - STUCK_AFTER_MS)) },
      { status: 'failed', retryAt: null, error: 'Interrupted. Check at the board whether the job appeared before you try again.' },
    );
    const jobs = await this.jobs
      .createQueryBuilder('job')
      .select('job.id')
      .where(`(job.status = :posted AND job.channels IS NOT NULL AND job.channels <> '[]')`, { posted: JobStatus.POSTED })
      .orWhere(
        (query) =>
          `job.id IN ${query.subQuery().select('p.jobId').from(JobPosting, 'p').where(`p.status <> 'removed'`).getQuery()}`,
      )
      .getMany();
    for (const { id } of jobs) {
      await this.sync(id).catch((error) => this.logger.error(`Job ${id} was not synchronized: ${error.message}`));
    }
  }

  private async syncCompany(tenantId: string) {
    for (const { id } of await this.jobs.find({ select: { id: true }, where: { tenantId, status: JobStatus.POSTED } })) {
      await this.sync(id);
    }
  }

  private async put(board: Board, job: Job, row: JobPosting | undefined, settings: JobBoardSettings, company: string) {
    const hash = createHash('sha256')
      .update(JSON.stringify([job.title, job.description, job.location, job.salary, job.salaryMin, job.salaryMax, job.currency, job.employmentType, job.workModel]))
      .digest('hex');
    if (row?.status === 'working') return;
    if (row && row.hash === hash && (row.status === 'live' || row.status === 'listed')) return;
    if (row?.status === 'failed' && row.hash === hash && !(row.retryAt && row.retryAt <= new Date())) return;

    const reads = board.via === 'feed' || (board.via === 'page' && !this.publishers.googleIsTold);
    // A closed message on Telegram stays closed; publishing again writes a new one.
    const externalId = row?.status === 'removed' ? undefined : row?.externalId;
    await this.run(board, job, row, hash, reads ? 'listed' : 'live', async (): Promise<Sent> => {
      if (reads) return {};
      if (board.via === 'page') {
        const url = this.page(company, job);
        await this.publishers.tellGoogle(url, 'URL_UPDATED');
        return { url };
      }
      return this.publishers.toTelegram(settings.boards[board.id], job, `${this.page(company, job)}?source=${board.id}`, externalId);
    });
  }

  private async takeDown(board: Board, job: Job, row: JobPosting, own: BoardSettings | undefined, company: string) {
    if (row.status === 'working') return;
    if (row.status === 'failed' && !row.externalId) {
      await this.postings.update(row.id, { status: 'removed', error: null, retryAt: null });
      return;
    }
    // A board that was switched off keeps its token until then, so its messages can still be closed.
    if (row.hash === REMOVING && !(row.retryAt && row.retryAt <= new Date())) return;
    await this.run(board, job, row, REMOVING, 'removed', async () => {
      if (board.via === 'page' && row.status === 'live') await this.publishers.tellGoogle(this.page(company, job), 'URL_DELETED');
      if (board.via === 'api' && row.externalId) await this.publishers.closeOnTelegram(own || {}, job, row.externalId);
      return { externalId: row.externalId, url: null };
    });
  }

  /** Claims the posting first, because every server process runs this. */
  private async run(
    board: Board,
    job: Job,
    row: JobPosting | undefined,
    hash: string,
    done: PostingStatus,
    work: () => Promise<Sent>,
  ) {
    if (row) {
      const { affected } = await this.postings.update(
        { id: row.id, status: row.status, attempts: row.attempts, hash: row.hash ?? IsNull() },
        { status: 'working' },
      );
      if (!affected) return;
    } else {
      const { identifiers } = await this.postings
        .createQueryBuilder()
        .insert()
        .values({ jobId: job.id, board: board.id, status: 'working' })
        .orIgnore()
        .execute();
      if (!identifiers[0]?.id) return;
      row = { id: identifiers[0].id, attempts: 0 } as JobPosting;
    }
    try {
      const sent = await work();
      await this.postings.update(row.id, {
        status: done,
        hash,
        error: null,
        attempts: 0,
        retryAt: null,
        externalId: sent.externalId ?? null,
        ...(sent.url !== undefined && { url: sent.url }),
      });
    } catch (error) {
      const attempts = row.attempts + 1;
      const again = error instanceof BoardError && error.temporary && attempts < MAX_ATTEMPTS;
      if (!(error instanceof BoardError)) this.logger.error(`${board.name}: ${error.stack}`);
      await this.postings.update(row.id, {
        status: 'failed',
        hash,
        attempts,
        error: error instanceof BoardError ? error.message : 'Something went wrong on our side',
        retryAt: again ? new Date(Date.now() + 2 ** attempts * 60000) : null,
      });
    }
  }

  // ---- What boards read ---------------------------------------------------------------

  /** Without a board: every open job. With one: only the jobs chosen for it. */
  async feed(company: string, boardId?: string, source = 'feed'): Promise<string> {
    const tenant = await this.dataSource.manager.findOneBy(Tenant, { domain: company, isActive: true });
    const board = boardId && boardById(boardId);
    if (!tenant || (boardId && board?.via !== 'feed')) throw new NotFoundException('Feed not found');
    const settings = await this.settings.get(tenant.id);
    const own = settings.boards?.[boardId];
    const open = await this.jobs.find({
      where: { tenantId: tenant.id, status: JobStatus.POSTED },
      order: { postedAt: 'DESC' },
    });
    if (own?.on && !(Date.now() - Date.parse(own.openedAt) < OPENED_EVERY_MS)) {
      await this.settings.setBoard(tenant.id, boardId, { openedAt: new Date().toISOString() });
    }
    const input = {
      company: tenant.settings?.brandName || tenant.name,
      site: `${siteUrl()}/careers/${encodeURIComponent(company)}`,
      source: boardId || source,
      country: settings.country,
      companyId: own?.companyId,
      applyUrl: settings.key && `${apiUrl()}/job-boards/apply/${settings.key}/talent`,
      jobs: board ? (own?.on ? open.filter((j) => (j.channels || []).includes(boardId)) : []) : open,
    };
    return boardId === 'linkedin' ? linkedInFeed(input) : commonFeed(input);
  }

  /** For search engines: the pages of all open jobs. */
  async sitemap() {
    const rows = await this.jobs.find({
      where: { status: JobStatus.POSTED, tenant: { isActive: true } },
      relations: { tenant: true },
      order: { postedAt: 'DESC' },
      take: 40000,
    });
    return rows.map((job) => ({ company: job.tenant.domain, id: job.id, changed: job.postedAt || job.createdAt }));
  }

  // ---- Helpers ------------------------------------------------------------------------

  private page = (company: string, job: Job) => `${siteUrl()}/careers/${encodeURIComponent(company)}/jobs/${job.id}`;

  private require(id: string): Board {
    const board = boardById(id);
    if (!board) throw new NotFoundException('Job board not found');
    return board;
  }

  private async requireJob(id: string, tenantId: string): Promise<Job> {
    const job = await this.jobs.findOneBy({ id, tenantId });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  private later(work: () => Promise<unknown>) {
    void work().catch((error) => this.logger.error(`Job boards: ${error.message}`));
  }
}
