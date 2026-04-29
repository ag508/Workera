import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Application } from '../database/entities/application.entity';
import { Candidate } from '../database/entities/candidate.entity';
import { Job } from '../database/entities/job.entity';
import { Resume } from '../database/entities/resume.entity';
import { NvidiaNimService } from '../ai/nvidia-nim.service';

export interface ApplicantFilters {
  /** Min years of experience (candidate-side). If JD min is 5, we default to 3 (overhead=2). */
  minExperience?: number;
  /** Max years of experience. If JD max is 8, we default to 10 (overhead=2). */
  maxExperience?: number;
  /** Required skills — candidate must have ALL of these (fuzzy substring, case-insensitive). */
  requiredSkills?: string[];
  /** Any-of skills — candidate must have AT LEAST ONE. */
  anySkills?: string[];
  /** Location filter (substring match, case-insensitive). */
  location?: string;
  /** Education keyword (e.g. "Bachelor", "PhD") — matched against resume text. */
  education?: string;
  /** Application statuses to include. Defaults to all except REJECTED. */
  statuses?: string[];
}

export interface ApplicantRanked {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  location?: string;
  skills: string[];
  experienceYears?: number;
  status: string;
  nlpScore: number; // 0-100, from heuristic pre-filter
  ragScore?: number; // 0-100, from LLM re-rank (only set for top-K)
  matchScore: number; // final combined
  reasoning?: string;
  strengths?: string[];
  gaps?: string[];
  source?: string;
}

export interface ApplicantSearchResult {
  jobId: string;
  totalApplicants: number;
  preFiltered: number;
  llmRanked: number;
  results: ApplicantRanked[];
  promptUsed?: string;
}

@Injectable()
export class ApplicantSearchService {
  private readonly logger = new Logger(ApplicantSearchService.name);

  constructor(
    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,
    @InjectRepository(Candidate)
    private readonly candidateRepo: Repository<Candidate>,
    @InjectRepository(Job)
    private readonly jobRepo: Repository<Job>,
    @InjectRepository(Resume)
    private readonly resumeRepo: Repository<Resume>,
    private readonly nim: NvidiaNimService,
  ) {}

  /**
   * Two-stage search:
   *   1) Heuristic NLP pre-filter over ALL applicants → top ~120
   *   2) LLM RAG re-rank over that shortlist → top N
   *
   * `prompt` is an optional free-text steer passed to the LLM (e.g. "prefer
   * candidates with fintech background, weigh algorithms > frameworks").
   */
  async search(
    tenantId: string,
    jobId: string,
    opts: {
      filters?: ApplicantFilters;
      prompt?: string;
      topN?: number;
      preFilterMax?: number;
    } = {},
  ): Promise<ApplicantSearchResult> {
    const job = await this.jobRepo.findOne({ where: { id: jobId, tenantId } });
    if (!job) throw new NotFoundException('Job not found');

    const topN = opts.topN ?? 10;
    const preFilterMax = opts.preFilterMax ?? 120;
    const filters = this.inheritFiltersFromJob(job, opts.filters || {});

    const applications = await this.applicationRepo.find({
      where: { jobId },
      relations: ['candidate'],
    });
    const totalApplicants = applications.length;

    if (applications.length === 0) {
      return {
        jobId,
        totalApplicants: 0,
        preFiltered: 0,
        llmRanked: 0,
        results: [],
        promptUsed: opts.prompt,
      };
    }

    // Fetch resumes in bulk for candidates we'll consider.
    const candIds = applications.map((a) => a.candidateId);
    const resumes = await this.resumeRepo.find({
      where: { candidateId: In(candIds) },
    });
    const resumeByCandidate = new Map<string, Resume>();
    for (const r of resumes) {
      const existing = resumeByCandidate.get(r.candidateId);
      if (!existing || (r.updatedAt?.getTime() || 0) > (existing.updatedAt?.getTime() || 0)) {
        resumeByCandidate.set(r.candidateId, r);
      }
    }

    // ----- Stage 1: heuristic pre-filter -----
    const scored = applications.map((app) => {
      const cand = app.candidate;
      const resume = resumeByCandidate.get(app.candidateId);
      const experience = this.resolveExperience(app, resume);
      const score = this.heuristicScore({ app, cand, resume, experience, filters, job });
      return { app, cand, resume, experience, score };
    });

    // Exclude rejected unless explicitly included
    const allowedStatuses =
      filters.statuses && filters.statuses.length > 0
        ? new Set(filters.statuses.map((s) => s.toLowerCase()))
        : new Set(['applied', 'screening', 'shortlisted', 'interview', 'offer', 'hired']);

    const preFiltered = scored
      .filter(({ app }) => allowedStatuses.has((app.status || '').toLowerCase()))
      .filter(({ score }) => score.eligibilityPassed)
      .sort((a, b) => b.score.total - a.score.total)
      .slice(0, preFilterMax);

    // ----- Stage 2: LLM RAG re-rank -----
    const baseResults: ApplicantRanked[] = preFiltered.map(({ app, cand, experience, score }) => ({
      applicationId: app.id,
      candidateId: cand.id,
      candidateName: `${cand.firstName || ''} ${cand.lastName || ''}`.trim() || cand.email,
      candidateEmail: cand.email,
      location: cand.location,
      skills: cand.skills || [],
      experienceYears: experience,
      status: app.status,
      nlpScore: Math.round(score.total),
      matchScore: Math.round(score.total),
      source: (app.aiAnalysis as any)?.source,
    }));

    let llmRanked = 0;
    const ragTargets = preFiltered.slice(0, Math.min(preFiltered.length, Math.max(topN * 3, 20)));

    if (this.nim.isEnabled() && ragTargets.length > 0) {
      try {
        const docs = ragTargets.map(({ app, cand, resume, experience }, i) => ({
          idx: i,
          applicationId: app.id,
          summary: this.buildCandidateSummary(cand, resume, experience, app),
        }));

        const prompt = this.buildRagPrompt(job, docs, opts.prompt, topN);
        const parsed = await this.nim.chatJSON<{
          ranked: Array<{
            idx: number;
            score: number;
            reasoning: string;
            strengths?: string[];
            gaps?: string[];
          }>;
        }>(
          'You are a recruitment AI. Return ONLY valid JSON, no prose.',
          prompt,
          { temperature: 0.2, maxTokens: 3000 },
        );

        const byIdx = new Map<number, { score: number; reasoning: string; strengths?: string[]; gaps?: string[] }>();
        for (const r of parsed.ranked || []) {
          if (typeof r.idx === 'number') byIdx.set(r.idx, r);
        }

        for (const doc of docs) {
          const r = byIdx.get(doc.idx);
          if (!r) continue;
          const base = baseResults.find((b) => b.applicationId === doc.applicationId);
          if (!base) continue;
          base.ragScore = Math.max(0, Math.min(100, Math.round(r.score)));
          base.reasoning = r.reasoning;
          base.strengths = r.strengths;
          base.gaps = r.gaps;
          base.matchScore = Math.round(base.nlpScore * 0.3 + base.ragScore * 0.7);
          llmRanked += 1;
        }
      } catch (err) {
        this.logger.warn(`LLM re-rank failed, returning NLP-only ranking: ${(err as Error).message}`);
      }
    }

    baseResults.sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));

    return {
      jobId,
      totalApplicants,
      preFiltered: preFiltered.length,
      llmRanked,
      results: baseResults.slice(0, topN),
      promptUsed: opts.prompt,
    };
  }

  // ---------------------------------------------------------------------------

  /** If the JD declares min/max experience, widen by 2yr on each side for the filter. */
  private inheritFiltersFromJob(job: Job, filters: ApplicantFilters): ApplicantFilters {
    const overhead = 2;
    const min = job.experienceMinYears;
    const max = job.experienceMaxYears;
    return {
      ...filters,
      minExperience:
        filters.minExperience ??
        (typeof min === 'number' ? Math.max(0, min - overhead) : undefined),
      maxExperience:
        filters.maxExperience ??
        (typeof max === 'number' ? max + overhead : undefined),
      requiredSkills: filters.requiredSkills,
      anySkills: filters.anySkills ?? job.skills,
      location: filters.location,
      education: filters.education,
      statuses: filters.statuses,
    };
  }

  private resolveExperience(app: Application, resume?: Resume): number | undefined {
    const fromAi = (app.aiAnalysis as any)?.experience;
    if (typeof fromAi === 'number' && fromAi > 0) return fromAi;

    const fromResume = (resume as any)?.parsedData?.totalYearsOfExperience;
    if (typeof fromResume === 'number' && fromResume > 0) return fromResume;

    const text = resume?.summary || resume?.rawText || '';
    const m = text.match(/(\d+(?:\.\d+)?)\s*\+?\s*years?\s+(?:of\s+)?experience/i);
    if (m) return parseFloat(m[1]);
    return undefined;
  }

  private heuristicScore(input: {
    app: Application;
    cand: Candidate;
    resume?: Resume;
    experience?: number;
    filters: ApplicantFilters;
    job: Job;
  }): { total: number; eligibilityPassed: boolean; breakdown: Record<string, number> } {
    const { app, cand, resume, experience, filters, job } = input;
    let eligibilityPassed = true;
    const breakdown: Record<string, number> = {};

    // Experience window
    if (typeof experience === 'number') {
      if (typeof filters.minExperience === 'number' && experience < filters.minExperience) {
        eligibilityPassed = false;
      }
      if (typeof filters.maxExperience === 'number' && experience > filters.maxExperience) {
        eligibilityPassed = false;
      }
      breakdown.experienceFit = eligibilityPassed ? 20 : 0;
    } else {
      // Unknown → soft pass
      breakdown.experienceFit = 10;
    }

    // Skills
    const candidateSkills = (cand.skills || []).map((s) => s.toLowerCase());
    const requiredSkills = (filters.requiredSkills || []).map((s) => s.toLowerCase());
    if (requiredSkills.length) {
      const hit = requiredSkills.every((rs) =>
        candidateSkills.some((cs) => cs.includes(rs) || rs.includes(cs)),
      );
      if (!hit) eligibilityPassed = false;
    }
    const anySkills = (filters.anySkills || []).map((s) => s.toLowerCase());
    const overlap = anySkills.filter((rs) =>
      candidateSkills.some((cs) => cs.includes(rs) || rs.includes(cs)),
    ).length;
    breakdown.skillOverlap = anySkills.length
      ? Math.round((overlap / anySkills.length) * 50)
      : 20;

    // Location
    if (filters.location) {
      const loc = (cand.location || '').toLowerCase();
      const ok = loc.includes(filters.location.toLowerCase());
      breakdown.location = ok ? 10 : 0;
      if (!ok && job.workModel?.toLowerCase() !== 'remote') {
        // soft signal, not eligibility
      }
    } else {
      breakdown.location = 5;
    }

    // Education keyword (search resume text)
    if (filters.education) {
      const text = (resume?.summary || resume?.rawText || '').toLowerCase();
      breakdown.education = text.includes(filters.education.toLowerCase()) ? 10 : 0;
    } else {
      breakdown.education = 5;
    }

    // Existing AI match score bonus (from initial parse)
    if (typeof app.matchScore === 'number' && app.matchScore > 0) {
      breakdown.priorMatch = Math.round(app.matchScore / 5); // up to 20
    } else {
      breakdown.priorMatch = 0;
    }

    const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
    return { total: Math.min(100, total), eligibilityPassed, breakdown };
  }

  private buildCandidateSummary(
    cand: Candidate,
    resume: Resume | undefined,
    experience: number | undefined,
    app: Application,
  ): string {
    const parts: string[] = [];
    parts.push(`Name: ${cand.firstName || ''} ${cand.lastName || ''}`.trim());
    if (cand.location) parts.push(`Location: ${cand.location}`);
    if (typeof experience === 'number') parts.push(`Experience: ${experience} years`);
    if (cand.skills?.length) parts.push(`Skills: ${cand.skills.join(', ')}`);
    if (app.aiAnalysis?.strengths?.length) parts.push(`Strengths: ${app.aiAnalysis.strengths.join('; ')}`);
    const resumeSnippet = (resume?.summary || resume?.rawText || '').slice(0, 1200);
    if (resumeSnippet) parts.push(`Resume:\n${resumeSnippet}`);
    return parts.join('\n');
  }

  private buildRagPrompt(
    job: Job,
    docs: Array<{ idx: number; summary: string }>,
    userPrompt: string | undefined,
    topN: number,
  ): string {
    return [
      'Rank the following candidates for this job. Score each candidate 0-100 ',
      'on how well they match. Higher score = better fit.\n\n',
      '--- JOB ---\n',
      `Title: ${job.title}\n`,
      job.department ? `Department: ${job.department}\n` : '',
      job.location ? `Location: ${job.location}\n` : '',
      typeof job.experienceMinYears === 'number'
        ? `Experience required: ${job.experienceMinYears}${typeof job.experienceMaxYears === 'number' ? '-' + job.experienceMaxYears : '+'} years\n`
        : '',
      job.skills?.length ? `Key skills: ${job.skills.join(', ')}\n` : '',
      `Description:\n${job.description}\n\n`,
      userPrompt ? `--- RECRUITER GUIDANCE ---\n${userPrompt}\n\n` : '',
      '--- CANDIDATES ---\n',
      ...docs.map((d) => `[idx=${d.idx}]\n${d.summary}\n\n`),
      `\nReturn JSON of the TOP ${topN} candidates:\n`,
      '{ "ranked": [ { "idx": number, "score": number, "reasoning": string, "strengths": [string], "gaps": [string] } ] }\n',
      'Only include the top candidates ranked by score (best first). Use their exact idx value.',
    ].join('');
  }
}
