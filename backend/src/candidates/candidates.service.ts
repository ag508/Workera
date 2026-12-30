import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ActivityFeedService } from '../activity-feed/activity-feed.service';
import { AiService } from '../ai/ai.service';
import { ApplicationsService } from '../applications/applications.service';
import { ResumeIntakeService } from '../applications/resume-intake.service';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { Candidate, Job, Resume } from '../database/entities';
import { ActivityType } from '../database/entities/activity-feed.entity';
import { unsubscribeUrl } from '../email/unsubscribe';
import { WorkeraEmailService } from '../email/workera-email.service';
import { FilesService, hasText, ResumeFile, ResumeUploadDto } from '../files/files.service';
import { GDPRService } from '../gdpr/gdpr.service';
import { AIResumeParserService, jobCriteria } from './ai-resume-parser.service';
import {
  CreateCandidateDto,
  ImportCandidateDto,
  SearchCandidatesDto,
  UpdateCandidateDto,
} from './candidates.dto';

const COLUMNS = [
  'firstName',
  'lastName',
  'phone',
  'location',
  'skills',
  'linkedin',
  'github',
  'portfolio',
] as const;
const PROFILE = ['summary', 'experience', 'education', 'certifications', 'projects'] as const;

class KnownCandidate extends ConflictException {
  constructor(
    readonly candidate: Candidate,
    email: string,
  ) {
    super(`${email} is already in your candidates`);
  }
}

const ROW_PROBLEM: Record<string, string> = {
  email: 'the email address is missing or not valid',
  firstName: 'the name is missing',
  lastName: 'the last name is missing',
};

@Injectable()
export class CandidatesService {
  private readonly logger = new Logger(CandidatesService.name);

  constructor(
    @InjectRepository(Candidate) private readonly candidates: Repository<Candidate>,
    private readonly applications: ApplicationsService,
    private readonly intake: ResumeIntakeService,
    private readonly parser: AIResumeParserService,
    private readonly files: FilesService,
    private readonly ai: AiService,
    private readonly email: WorkeraEmailService,
    private readonly activity: ActivityFeedService,
    private readonly privacy: GDPRService,
  ) {}

  async create(dto: CreateCandidateDto, actor: AuthUser): Promise<Candidate> {
    await this.requireNew(dto.email, actor.tenantId);
    const candidate = await this.candidates.save(
      this.candidates.create({ ...dto, skills: dto.skills || [], tenantId: actor.tenantId }),
    );
    await this.log(ActivityType.CANDIDATE_CREATED, candidate, actor, 'was added');
    return candidate;
  }

  /** Uploading the same folder again changes nothing. */
  async fromFolder({ resume, jobId }: { resume: ResumeUploadDto; jobId?: string }, actor: AuthUser) {
    let candidate: Candidate;
    let isNew = true;
    try {
      candidate = await this.createFromResume(resume, actor, true);
    } catch (error) {
      if (!(error instanceof KnownCandidate)) throw error;
      candidate = error.candidate;
      isNew = false;
    }
    let onJob = false;
    if (jobId) {
      try {
        await this.applications.add(actor.tenantId, candidate.id, jobId, actor);
        onJob = true;
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
      }
    }
    const { id, firstName, lastName, email } = candidate;
    return { candidate: { id, firstName, lastName, email }, isNew, onJob };
  }

  async createFromResume(upload: ResumeUploadDto, actor: AuthUser, quickly = false): Promise<Candidate> {
    const file = await this.files.readResume(upload);
    const { personalInfo } = await (quickly ? this.parser.parseQuickly(file.text) : this.parser.parseResumeWithAI(file.text));
    if (!personalInfo.email) {
      throw new BadRequestException(
        hasText(file.text)
          ? 'No email address found in this resume. Add the candidate by hand.'
          : 'No text could be read in this file. Add the candidate by hand and attach the file there.',
      );
    }
    const email = personalInfo.email.toLowerCase();
    const candidate = await this.candidates.manager.transaction(async (manager) => {
      // A folder may hold two resumes of one person, read at the same moment.
      await manager.query('select pg_advisory_xact_lock(hashtext($1))', [`candidate:${actor.tenantId}:${email}`]);
      await this.requireNew(email, actor.tenantId);
      return manager.save(
        manager.create(Candidate, {
          email,
          firstName: personalInfo.firstName || email.split('@')[0],
          lastName: personalInfo.lastName || '',
          skills: [],
          tenantId: actor.tenantId,
        }),
      );
    });
    await this.addResume(candidate, file);
    await this.log(ActivityType.CANDIDATE_CREATED, candidate, actor, 'was added from a resume');
    return this.get(candidate.id, actor.tenantId);
  }

  list(tenantId: string): Promise<Candidate[]> {
    return this.candidates.find({
      where: { tenantId },
      relations: { resumes: true, applications: { job: true } },
      order: { createdAt: 'DESC' },
    });
  }

  async get(id: string, tenantId: string): Promise<Candidate> {
    const candidate = await this.candidates.findOne({
      where: { id, tenantId },
      relations: { resumes: true, applications: { job: true } },
      order: { resumes: { createdAt: 'DESC' } },
    });
    if (!candidate) throw new NotFoundException('Candidate not found');
    return candidate;
  }

  async update(id: string, dto: UpdateCandidateDto, actor: AuthUser): Promise<Candidate> {
    const candidate = await this.get(id, actor.tenantId);
    const changes: Partial<Candidate> = {};
    for (const key of COLUMNS) if (dto[key] !== undefined) (changes as any)[key] = dto[key];
    const profile: Record<string, any> = { ...candidate.profile };
    for (const key of PROFILE) if (dto[key] !== undefined) profile[key] = dto[key];
    if (Object.keys(profile).length) changes.profile = profile;
    if (Object.keys(changes).length) {
      await this.candidates.update(id, changes as any);
      await this.log(ActivityType.CANDIDATE_UPDATED, candidate, actor, 'was updated');
    }
    return this.get(id, actor.tenantId);
  }

  async uploadResume(
    id: string,
    input: { resume?: ResumeUploadDto; resumeText?: string },
    actor: AuthUser,
  ): Promise<Resume> {
    const candidate = await this.get(id, actor.tenantId);
    const upload = input.resume || {
      fileName: 'resume.txt',
      contentBase64: Buffer.from(input.resumeText || '').toString('base64'),
    };
    if (!upload.contentBase64) throw new BadRequestException('Attach a resume or paste its text');
    const resume = await this.addResume(candidate, await this.files.readResume(upload));
    await this.log(ActivityType.RESUME_UPLOADED, candidate, actor, 'has a new resume');
    return resume;
  }

  async search(tenantId: string, dto: SearchCandidatesDto) {
    const { page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'DESC' } = dto;
    const query = this.candidates
      .createQueryBuilder('candidate')
      .leftJoinAndSelect('candidate.resumes', 'resume')
      .where('candidate.tenantId = :tenantId', { tenantId });

    const skills = (dto.skills || []).map((s) => s.trim()).filter(Boolean);
    if (skills.length) {
      // `skills` is a JSON array in a text column; match whole entries, any of them.
      const any = skills.map((_, i) => `candidate.skills ILIKE :skill${i}`).join(' OR ');
      const like = (s: string) => `%${JSON.stringify(s).replace(/[\\%_]/g, '\\$&')}%`;
      query.andWhere(
        `(${any})`,
        Object.fromEntries(skills.map((s, i) => [`skill${i}`, like(s)])),
      );
    }
    if (dto.location) {
      query.andWhere('candidate.location ILIKE :location', { location: `%${dto.location}%` });
    }
    if (dto.searchTerm) {
      query.andWhere(
        `(candidate.firstName || ' ' || candidate.lastName || ' ' || candidate.email || ' ' || COALESCE(candidate.skills, '')) ILIKE :term`,
        { term: `%${dto.searchTerm}%` },
      );
    }
    if (dto.createdAfter) query.andWhere('candidate.createdAt >= :createdAfter', dto);
    if (dto.createdBefore) query.andWhere('candidate.createdAt <= :createdBefore', dto);

    const [data, total] = await query
      .orderBy(`candidate.${sortBy}`, sortOrder)
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const totalPages = Math.ceil(total / limit);
    return {
      data,
      pagination: { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
    };
  }

  /** How the newest resume fits a job, judged by AI when available and by skills otherwise. */
  async analyze(id: string, jobId: string, tenantId: string) {
    const candidate = await this.get(id, tenantId);
    const job = await this.candidates.manager.findOneBy(Job, { id: jobId, tenantId });
    if (!job) throw new NotFoundException('Job not found');
    const resume = candidate.resumes.find((r) => r.rawText);
    if (!resume) throw new BadRequestException('This candidate has no readable resume');

    const criteria = jobCriteria(job);
    const description = [
      job.title,
      job.description,
      `Skills: ${criteria.skills.join(', ')}`,
      criteria.minExperience && `At least ${criteria.minExperience} years of experience`,
    ]
      .filter(Boolean)
      .join('\n');
    const judged = await this.ai.assessFit(resume.rawText, description);
    if (judged) return { method: 'ai', ...judged };

    if (!criteria.skills.length && !criteria.minExperience) {
      throw new BadRequestException('Add skills or experience to the job to compare candidates with it');
    }
    const parsed = await this.parser.parseResumeWithAI(resume.rawText);
    const match = await this.parser.calculateJobMatchScore(parsed, criteria);
    return {
      method: 'skills',
      matchScore: Math.round(match.score),
      strengths: match.matchedSkills,
      gaps: match.missingSkills,
      recommendation: match.recommendations[0] || '',
    };
  }

  // ---- Many at once -----------------------------------------------------------------

  /** Row by row, so that one bad line does not stop the others. */
  async bulkImport(rows: object[], actor: AuthUser) {
    const errors: string[] = [];
    for (const [index, given] of rows.entries()) {
      const row = plainToInstance(ImportCandidateDto, given);
      const problems = await validate(row, { whitelist: true });
      if (problems.length) {
        const name = `${row.firstName || ''} ${row.lastName || ''}`.trim() || row.email;
        // As a spreadsheet counts: the first row holds the names of the columns.
        errors.push(`Row ${index + 2}${name ? ` (${name})` : ''}: ${problems.map((p) => ROW_PROBLEM[p.property] || `check "${p.property}"`).join(', ')}`);
        continue;
      }
      try {
        await this.requireNew(row.email, actor.tenantId);
        await this.candidates.save(
          this.candidates.create({ ...row, skills: row.skills || [], tenantId: actor.tenantId }),
        );
      } catch (error) {
        errors.push(`${row.email}: ${error.message}`);
      }
    }
    return { imported: rows.length - errors.length, failed: errors.length, errors };
  }

  async bulkTag(ids: string[], tags: string[], tenantId: string) {
    const found = await this.candidates.findBy({ id: In(ids), tenantId });
    for (const candidate of found) {
      await this.candidates.update(candidate.id, {
        tags: [...new Set([...(candidate.tags || []), ...tags])],
      });
    }
    return { tagged: found.length, failed: ids.length - found.length };
  }

  async bulkEmail(ids: string[], subject: string, message: string, actor: AuthUser) {
    if (!this.email.isReady()) {
      throw new BadRequestException('Email is not set up on this server, so nothing can be sent');
    }
    const found = await this.candidates.findBy({
      id: In(ids),
      tenantId: actor.tenantId,
      emailOptOut: false,
    });
    let sent = 0;
    let waiting = 0;
    for (const candidate of found) {
      const { success, queued, error } = await this.email.sendLetter(
        candidate.email,
        { subject, text: message },
        { tenantId: actor.tenantId, answers: actor, unsubscribeUrl: unsubscribeUrl(candidate.id), notNow: waiting > 0 },
      );
      if (queued) waiting++;
      else if (success) sent++;
      else this.logger.warn(`Bulk email to candidate ${candidate.id} failed: ${error}`);
    }
    return { sent, waiting, failed: ids.length - sent - waiting };
  }

  async bulkExport(ids: string[], tenantId: string) {
    const found = await this.candidates.find({
      where: { id: In(ids), tenantId },
      relations: { resumes: true, applications: true },
    });
    return found.map((c) => ({
      id: c.id,
      email: c.email,
      firstName: c.firstName,
      lastName: c.lastName,
      phone: c.phone,
      location: c.location,
      skills: c.skills,
      tags: c.tags,
      resumesCount: c.resumes.length,
      applicationsCount: c.applications.length,
      createdAt: c.createdAt,
    }));
  }

  /** Removes each candidate with everything that hangs off them, or not at all. */
  async bulkDelete(ids: string[], actor: AuthUser) {
    let deleted = 0;
    for (const id of ids) {
      const candidate = await this.candidates.findOneBy({ id, tenantId: actor.tenantId });
      if (!candidate) continue;
      try {
        await this.privacy.removeFromCompany(candidate);
        deleted++;
      } catch (error) {
        this.logger.error(`Could not delete candidate ${id}: ${error.message}`);
      }
    }
    return { deleted, failed: ids.length - deleted };
  }

  // ---- Helpers ------------------------------------------------------------------------

  private async addResume(candidate: Candidate, file: ResumeFile): Promise<Resume> {
    const { manager } = this.candidates;
    const resume = await manager.transaction((tx) => this.intake.attach(tx, candidate, file));
    if (resume.rawText) await this.intake.parse(resume);
    return manager.findOneByOrFail(Resume, { id: resume.id });
  }

  private async requireNew(email: string, tenantId: string) {
    const candidate = await this.applications.findCandidate(email, tenantId);
    if (candidate) throw new KnownCandidate(candidate, email);
  }

  private async log(type: ActivityType, candidate: Candidate, actor: AuthUser, what: string) {
    const name = `${candidate.firstName} ${candidate.lastName}`.trim();
    try {
      await this.activity.logActivity({
        tenantId: actor.tenantId,
        activityType: type,
        actorId: actor.userId,
        actorEmail: actor.email,
        entityType: 'candidate',
        entityId: candidate.id,
        entityName: name,
        description: `${name} ${what}`,
      });
    } catch (error) {
      this.logger.error(`Activity not recorded: ${error.message}`);
    }
  }
}
