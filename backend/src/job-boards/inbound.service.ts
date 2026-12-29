import { BadRequestException, ConflictException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isEmail } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import { ApplicationsService } from '../applications/applications.service';
import { InboundApplication } from '../database/entities/inbound-application.entity';
import { Job } from '../database/entities/job.entity';
import { StoredFile } from '../database/entities/stored-file.entity';
import { FilesService, ResumeFile, ResumeUploadDto } from '../files/files.service';
import { ReadResume, readByRules, splitName } from '../candidates/resume-rules';
import { boardById } from './boards';

export interface Arrival {
  board: string;
  /** The same for every delivery of the same application. */
  externalId: string;
  jobId?: string;
  subject?: string;
  person: { name?: string; firstName?: string; lastName?: string; email?: string; phone?: string };
  coverLetter?: string;
  answers?: Record<string, unknown>;
  resume?: ResumeUploadDto;
}

/**
 * Takes in applications from job boards, whichever way they arrive. What is
 * clear becomes an application at once, through the same door as every other;
 * the rest waits for a person instead of being guessed or lost.
 */
@Injectable()
export class InboundService {
  private readonly logger = new Logger(InboundService.name);

  constructor(
    @InjectRepository(InboundApplication) private readonly rows: Repository<InboundApplication>,
    @InjectRepository(Job) private readonly jobs: Repository<Job>,
    private readonly dataSource: DataSource,
    private readonly applications: ApplicationsService,
    private readonly files: FilesService,
  ) {}

  async receive(tenantId: string, arrival: Arrival): Promise<InboundApplication> {
    const known = { tenantId, externalId: arrival.externalId.slice(0, 500) };
    const { identifiers } = await this.rows
      .createQueryBuilder()
      .insert()
      .values({ ...known, board: arrival.board, status: 'working' })
      .orIgnore()
      .execute();
    if (!identifiers[0]?.id) return this.rows.findOneBy(known);
    const id = identifiers[0].id;

    let file: ResumeFile;
    let problem: string;
    try {
      file = arrival.resume && (await this.files.readResume(arrival.resume));
    } catch (error) {
      problem = error.message;
    }
    const found: Partial<ReadResume> = file ? readByRules(file.text) : {};
    const person = {
      ...splitName(arrival.person.name || found.name),
      ...(arrival.person.firstName && { firstName: arrival.person.firstName, lastName: arrival.person.lastName || '' }),
      email: (arrival.person.email || found.email)?.toLowerCase(),
      phone: arrival.person.phone || found.phone,
    };
    const job = arrival.jobId && (await this.jobs.findOneBy({ id: arrival.jobId, tenantId }));
    problem ||= !job
      ? 'It does not say which job this is for'
      : !isEmail(person.email)
        ? 'No email address was found'
        : !person.firstName
          ? 'No name was found'
          : undefined;

    if (!problem) {
      try {
        return await this.accept(id, arrival.board, job, person, arrival.resume, arrival.coverLetter, arrival.answers);
      } catch (error) {
        if (!(error instanceof HttpException)) this.logger.error(`Application ${id}: ${error.stack}`);
        problem = error instanceof HttpException ? error.message : 'Something went wrong while adding it';
      }
    }
    const stored = file && (await this.files.store(this.dataSource.manager, tenantId, file));
    await this.rows.update(id, {
      status: 'review',
      reason: problem,
      subject: arrival.subject?.slice(0, 300),
      person,
      coverLetter: arrival.coverLetter?.slice(0, 20000),
      jobId: job?.id || null,
      fileId: stored?.id || null,
    });
    return this.rows.findOneBy({ id });
  }

  /** Those that wait for a person. */
  async waiting(tenantId: string) {
    const rows = await this.rows.find({ where: { tenantId, status: 'review' }, order: { createdAt: 'DESC' }, take: 200 });
    return rows.map(({ id, board, reason, subject, person, jobId, fileId, coverLetter, createdAt }) => ({
      id, board, reason, subject, person, jobId, coverLetter, createdAt,
      boardName: boardById(board)?.name || null,
      fileUrl: fileId && `/files/${fileId}`,
    }));
  }

  async assign(
    id: string,
    tenantId: string,
    given: { jobId: string; firstName: string; lastName: string; email: string },
  ) {
    const row = await this.require(id, tenantId);
    const job = await this.jobs.findOneBy({ id: given.jobId, tenantId });
    if (!job) throw new NotFoundException('Job not found');
    const { jobId: _jobId, ...person } = given;
    const file = row.fileId && (await this.files.open(row.fileId, { tenantId }));
    const resume = file && { fileName: file.name, contentBase64: file.content.toString('base64') };
    const { affected } = await this.rows.update({ id, status: 'review' }, { status: 'working' });
    if (!affected) throw new ConflictException('Someone else is adding this application');
    try {
      const done = await this.accept(id, row.board, job, { ...person, phone: row.person?.phone }, resume, row.coverLetter);
      if (done.status === 'duplicate') throw new ConflictException('This person has already applied for this job');
      if (file) await this.dataSource.manager.delete(StoredFile, file.id);
      return { applicationId: done.applicationId };
    } catch (error) {
      if (!(error instanceof ConflictException)) await this.rows.update(id, { status: 'review' });
      else if (file) await this.dataSource.manager.delete(StoredFile, file.id);
      throw error;
    }
  }

  async dismiss(id: string, tenantId: string): Promise<void> {
    const row = await this.require(id, tenantId);
    if (row.fileId) await this.dataSource.manager.delete(StoredFile, row.fileId);
    await this.settle(id, { status: 'dismissed' });
  }

  private async accept(
    id: string,
    board: string,
    job: Job,
    person: { firstName: string; lastName: string; email: string; phone?: string },
    resume?: ResumeUploadDto,
    coverLetter?: string,
    answers: Record<string, unknown> = {},
  ): Promise<InboundApplication> {
    try {
      const application = await this.applications.submit({ job, person, resume, coverLetter, answers, source: board });
      await this.settle(id, { status: 'added', applicationId: application.id });
    } catch (error) {
      if (!(error instanceof ConflictException)) throw error;
      await this.settle(id, { status: 'duplicate' });
    }
    return this.rows.findOneBy({ id });
  }

  private settle(id: string, values: Partial<InboundApplication>) {
    return this.rows.update(id, {
      ...values, reason: null, subject: null, person: null, coverLetter: null, jobId: null, fileId: null,
    });
  }

  private async require(id: string, tenantId: string): Promise<InboundApplication> {
    const row = await this.rows.findOneBy({ id, tenantId });
    if (!row) throw new NotFoundException('Application not found');
    if (row.status !== 'review') throw new BadRequestException('This application is already dealt with');
    return row;
  }
}
