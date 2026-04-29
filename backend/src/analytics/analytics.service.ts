import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Job,
  Candidate,
  Application,
  Interview,
  ApplicationStatus,
  InterviewStatus,
  JobStatus,
} from '../database/entities';

export interface DashboardMetrics {
  totalJobs: number;
  activeJobs: number;
  totalCandidates: number;
  totalApplications: number;
  upcomingInterviews: number;
}

export interface ApplicationStatusDistribution {
  status: string;
  count: number;
  percentage: number;
}

export interface HiringFunnelMetrics {
  applied: number;
  screening: number;
  shortlisted: number;
  interview: number;
  offer: number;
  hired: number;
  rejected: number;
}

export interface TopSkill {
  skill: string;
  count: number;
}

export interface InterviewMetrics {
  total: number;
  scheduled: number;
  completed: number;
  cancelled: number;
  averageRating?: number;
}

export interface JobPerformance {
  jobId: string;
  jobTitle: string;
  applicationsCount: number;
  shortlistedCount: number;
  interviewsCount: number;
  offersCount: number;
  hiredCount: number;
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Job)
    private jobRepository: Repository<Job>,
    @InjectRepository(Candidate)
    private candidateRepository: Repository<Candidate>,
    @InjectRepository(Application)
    private applicationRepository: Repository<Application>,
    @InjectRepository(Interview)
    private interviewRepository: Repository<Interview>,
  ) {}

  async getDashboardMetrics(tenantId: string): Promise<DashboardMetrics> {
    const [totalJobs, activeJobs, totalCandidates, totalApplications] = await Promise.all([
      this.jobRepository.count({ where: { tenantId } }),
      this.jobRepository.count({ where: { tenantId, status: JobStatus.POSTED } }),
      this.candidateRepository.count({ where: { tenantId } }),
      this.applicationRepository
        .createQueryBuilder('application')
        .leftJoin('application.job', 'job')
        .where('job.tenantId = :tenantId', { tenantId })
        .getCount(),
    ]);

    const now = new Date();
    const interviews = await this.interviewRepository
      .createQueryBuilder('interview')
      .leftJoin('interview.application', 'application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('interview.scheduledAt > :now', { now })
      .andWhere('interview.status IN (:...statuses)', {
        statuses: [InterviewStatus.SCHEDULED, InterviewStatus.CONFIRMED],
      })
      .getCount();

    return {
      totalJobs,
      activeJobs,
      totalCandidates,
      totalApplications,
      upcomingInterviews: interviews,
    };
  }

  async getApplicationStatusDistribution(tenantId: string): Promise<ApplicationStatusDistribution[]> {
    const applications = await this.applicationRepository
      .createQueryBuilder('application')
      .select('application.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .groupBy('application.status')
      .getRawMany();

    const total = applications.reduce((sum, app) => sum + parseInt(app.count), 0);

    return applications.map(app => ({
      status: app.status,
      count: parseInt(app.count),
      percentage: total > 0 ? (parseInt(app.count) / total) * 100 : 0,
    }));
  }

  async getHiringFunnelMetrics(tenantId: string, jobId?: string): Promise<HiringFunnelMetrics> {
    const queryBuilder = this.applicationRepository
      .createQueryBuilder('application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId });

    if (jobId) {
      queryBuilder.andWhere('application.jobId = :jobId', { jobId });
    }

    const applications = await queryBuilder.getMany();

    const funnel: HiringFunnelMetrics = {
      applied: 0,
      screening: 0,
      shortlisted: 0,
      interview: 0,
      offer: 0,
      hired: 0,
      rejected: 0,
    };

    applications.forEach(app => {
      const status = app.status.toLowerCase();
      if (status in funnel) {
        funnel[status as keyof HiringFunnelMetrics]++;
      }
    });

    return funnel;
  }

  async getTopSkills(tenantId: string, limit: number = 10): Promise<TopSkill[]> {
    const candidates = await this.candidateRepository.find({
      where: { tenantId },
      select: ['skills'],
    });

    const skillCounts: Record<string, number> = {};

    candidates.forEach(candidate => {
      if (candidate.skills && Array.isArray(candidate.skills)) {
        candidate.skills.forEach(skill => {
          skillCounts[skill] = (skillCounts[skill] || 0) + 1;
        });
      }
    });

    return Object.entries(skillCounts)
      .map(([skill, count]) => ({ skill, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  async getInterviewMetrics(tenantId: string): Promise<InterviewMetrics> {
    const interviews = await this.interviewRepository
      .createQueryBuilder('interview')
      .leftJoin('interview.application', 'application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .getMany();

    const metrics: InterviewMetrics = {
      total: interviews.length,
      scheduled: 0,
      completed: 0,
      cancelled: 0,
    };

    let totalRatings = 0;
    let ratingCount = 0;

    interviews.forEach(interview => {
      if (interview.status === InterviewStatus.SCHEDULED || interview.status === InterviewStatus.CONFIRMED) {
        metrics.scheduled++;
      } else if (interview.status === InterviewStatus.COMPLETED) {
        metrics.completed++;
        if (interview.feedback?.rating) {
          totalRatings += interview.feedback.rating;
          ratingCount++;
        }
      } else if (interview.status === InterviewStatus.CANCELLED) {
        metrics.cancelled++;
      }
    });

    if (ratingCount > 0) {
      metrics.averageRating = totalRatings / ratingCount;
    }

    return metrics;
  }

  async getJobPerformance(tenantId: string, limit: number = 10): Promise<JobPerformance[]> {
    const jobs = await this.jobRepository.find({
      where: { tenantId },
      relations: ['applications'],
      order: { createdAt: 'DESC' },
      take: limit,
    });

    const performance = await Promise.all(
      jobs.map(async job => {
        const applications = await this.applicationRepository.find({
          where: { jobId: job.id },
        });

        return {
          jobId: job.id,
          jobTitle: job.title,
          applicationsCount: applications.length,
          shortlistedCount: applications.filter(a => a.status === ApplicationStatus.SHORTLISTED).length,
          interviewsCount: applications.filter(
            a => a.status === ApplicationStatus.INTERVIEW || a.status === ApplicationStatus.OFFER
          ).length,
          offersCount: applications.filter(a => a.status === ApplicationStatus.OFFER).length,
          hiredCount: applications.filter(a => a.status === ApplicationStatus.HIRED).length,
        };
      })
    );

    return performance.sort((a, b) => b.applicationsCount - a.applicationsCount);
  }

  async getTimeToHire(tenantId: string): Promise<{ averageDays: number; median: number }> {
    const hiredApplications = await this.applicationRepository
      .createQueryBuilder('application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('application.status = :status', { status: ApplicationStatus.HIRED })
      .getMany();

    if (hiredApplications.length === 0) {
      return { averageDays: 0, median: 0 };
    }

    const daysToHire = hiredApplications.map(app => {
      const start = new Date(app.createdAt);
      const end = new Date(app.updatedAt);
      return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    });

    const average = daysToHire.reduce((sum, days) => sum + days, 0) / daysToHire.length;

    daysToHire.sort((a, b) => a - b);
    const median = daysToHire[Math.floor(daysToHire.length / 2)];

    return {
      averageDays: Math.round(average),
      median,
    };
  }

  async getApplicationTrends(
    tenantId: string,
    days: number = 30
  ): Promise<Array<{ date: string; count: number }>> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const applications = await this.applicationRepository
      .createQueryBuilder('application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('application.createdAt >= :startDate', { startDate })
      .orderBy('application.createdAt', 'ASC')
      .getMany();

    const dailyCounts: Record<string, number> = {};

    applications.forEach(app => {
      const date = app.createdAt.toISOString().split('T')[0];
      dailyCounts[date] = (dailyCounts[date] || 0) + 1;
    });

    return Object.entries(dailyCounts).map(([date, count]) => ({ date, count }));
  }

  /**
   * Oracle-style conversion rates per pipeline stage.
   * Applied → Screening → Shortlisted → Interview → Offer → Hired.
   */
  async getConversionRates(tenantId: string, jobId?: string) {
    const funnel = await this.getHiringFunnelMetrics(tenantId, jobId);
    // Applications sit in exactly one status at a time. Build a CUMULATIVE
    // count per stage (everyone at or past that stage) so conversion rates
    // never exceed 100%.
    const applied =
      funnel.applied + funnel.screening + funnel.shortlisted + funnel.interview + funnel.offer + funnel.hired;
    const screening =
      funnel.screening + funnel.shortlisted + funnel.interview + funnel.offer + funnel.hired;
    const shortlisted = funnel.shortlisted + funnel.interview + funnel.offer + funnel.hired;
    const interview = funnel.interview + funnel.offer + funnel.hired;
    const offer = funnel.offer + funnel.hired;
    const hired = funnel.hired;

    const pct = (num: number, den: number) =>
      den === 0 ? 0 : Math.round((num / den) * 1000) / 10;
    return [
      { stage: 'Applied → Screening', from: applied, to: screening, rate: pct(screening, applied) },
      { stage: 'Screening → Shortlisted', from: screening, to: shortlisted, rate: pct(shortlisted, screening) },
      { stage: 'Shortlisted → Interview', from: shortlisted, to: interview, rate: pct(interview, shortlisted) },
      { stage: 'Interview → Offer', from: interview, to: offer, rate: pct(offer, interview) },
      { stage: 'Offer → Hired', from: offer, to: hired, rate: pct(hired, offer) },
    ];
  }

  /** Source-of-hire: breakdown of applications by `aiAnalysis.source` metadata. */
  async getSourceOfHire(tenantId: string) {
    const apps = await this.applicationRepository
      .createQueryBuilder('application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .getMany();
    const counts: Record<string, { applications: number; hired: number }> = {};
    for (const a of apps) {
      const src = (a.aiAnalysis as any)?.source || 'Direct';
      if (!counts[src]) counts[src] = { applications: 0, hired: 0 };
      counts[src].applications += 1;
      if (a.status === ApplicationStatus.HIRED) counts[src].hired += 1;
    }
    const total = apps.length || 1;
    return Object.entries(counts)
      .map(([source, c]) => ({
        source,
        applications: c.applications,
        hired: c.hired,
        share: Math.round((c.applications / total) * 1000) / 10,
      }))
      .sort((a, b) => b.applications - a.applications);
  }

  /**
   * Requisition aging buckets (how long open requisitions have been active).
   * Requires requisitions module data; safe if unavailable.
   */
  async getRequisitionAging(tenantId: string) {
    const jobs = await this.jobRepository.find({
      where: { tenantId, status: JobStatus.POSTED },
    });
    const now = Date.now();
    const buckets = [
      { range: '0-7 days', count: 0 },
      { range: '8-14 days', count: 0 },
      { range: '15-30 days', count: 0 },
      { range: '31-60 days', count: 0 },
      { range: '60+ days', count: 0 },
    ];
    for (const j of jobs) {
      const days = Math.floor((now - new Date(j.createdAt).getTime()) / 86_400_000);
      if (days <= 7) buckets[0].count += 1;
      else if (days <= 14) buckets[1].count += 1;
      else if (days <= 30) buckets[2].count += 1;
      else if (days <= 60) buckets[3].count += 1;
      else buckets[4].count += 1;
    }
    return buckets;
  }

  /** Offer acceptance rate. */
  async getOfferAcceptanceRate(tenantId: string) {
    const offers = await this.applicationRepository
      .createQueryBuilder('application')
      .leftJoin('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('application.status IN (:...statuses)', {
        statuses: [ApplicationStatus.OFFER, ApplicationStatus.HIRED, ApplicationStatus.REJECTED],
      })
      .getMany();

    const offered = offers.length;
    const hired = offers.filter((a) => a.status === ApplicationStatus.HIRED).length;
    const rate = offered === 0 ? 0 : Math.round((hired / offered) * 1000) / 10;
    return { offered, hired, acceptanceRate: rate };
  }

  /**
   * Cost-per-hire, estimated from linked requisition salary midpoints when
   * present, scaled by a 25% recruiting overhead. Honest heuristic — for
   * proper analytics you'd pipe in ATS+finance data.
   */
  async getCostPerHire(tenantId: string) {
    const hired = await this.applicationRepository
      .createQueryBuilder('application')
      .leftJoinAndSelect('application.job', 'job')
      .where('job.tenantId = :tenantId', { tenantId })
      .andWhere('application.status = :status', { status: ApplicationStatus.HIRED })
      .getMany();

    if (hired.length === 0) return { averageUsd: 0, totalHires: 0 };

    const sum = hired.reduce((acc, app) => {
      const job = app.job as any;
      const mid =
        (job?.salaryMin && job?.salaryMax) ? (Number(job.salaryMin) + Number(job.salaryMax)) / 2 : 0;
      return acc + mid * 0.25; // 25% recruiting overhead heuristic
    }, 0);
    return {
      averageUsd: Math.round(sum / hired.length),
      totalHires: hired.length,
    };
  }
}
