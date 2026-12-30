import { Injectable } from '@nestjs/common';
import { DataSource, In, MoreThan } from 'typeorm';
import {
  Application,
  ApplicationStatus,
  Candidate,
  Interview,
  InterviewStatus,
  Job,
  JobRequisition,
  JobStatus,
  PIPELINE,
  RequisitionStatus,
} from '../database/entities';

const DAY = 86400000;
const HIRED = PIPELINE.indexOf(ApplicationStatus.HIRED);
const AGE_BUCKETS = [
  { range: '0-14 days', upTo: 14 },
  { range: '15-30 days', upTo: 30 },
  { range: '31-60 days', upTo: 60 },
  { range: 'Over 60 days', upTo: Infinity },
];

const percent = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 1000) / 10 : null;
const reached = (a: Application) => Math.max(a.stageReached, PIPELINE.indexOf(a.status));
const day = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Figures come from recorded events only. Where there is nothing to measure the
 * answer is null, so the interface can say "no data" instead of "0%".
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  async dashboard(tenantId: string) {
    const { manager } = this.dataSource;
    const weekAgo = MoreThan(new Date(Date.now() - 7 * DAY));
    const job = { tenantId };
    const [
      totalJobs,
      activeJobs,
      totalCandidates,
      newCandidates,
      totalApplications,
      newApplications,
      upcomingInterviews,
      openOffers,
    ] = await Promise.all([
      manager.countBy(Job, { tenantId }),
      manager.countBy(Job, { tenantId, status: JobStatus.POSTED }),
      manager.countBy(Candidate, { tenantId }),
      manager.countBy(Candidate, { tenantId, createdAt: weekAgo }),
      manager.countBy(Application, { job }),
      manager.countBy(Application, { job, createdAt: weekAgo }),
      manager.countBy(Interview, {
        application: { job },
        scheduledAt: MoreThan(new Date()),
        status: In([InterviewStatus.SCHEDULED, InterviewStatus.CONFIRMED, InterviewStatus.RESCHEDULED]),
      }),
      manager.countBy(Application, { job, status: ApplicationStatus.OFFER }),
    ]);
    const rows = await manager
      .createQueryBuilder(Application, 'a')
      .innerJoin('a.job', 'job')
      .select('a.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .where('job.tenantId = :tenantId', { tenantId })
      .groupBy('a.status')
      .getRawMany<{ status: string; count: number }>();
    const stages = Object.values(ApplicationStatus).map((status) => ({
      status,
      count: rows.find((r) => r.status === status)?.count || 0,
    }));
    return {
      totalJobs,
      activeJobs,
      totalCandidates,
      newCandidates,
      totalApplications,
      newApplications,
      upcomingInterviews,
      openOffers,
      stages,
    };
  }

  /** Follows the applications received in the period, wherever they are today. */
  async report(tenantId: string, days: number, jobId?: string) {
    const today = new Date(`${day(new Date())}T00:00:00Z`).getTime();
    const from = new Date(today - (days - 1) * DAY);
    const applications = await this.dataSource.manager.find(Application, {
      where: { job: { tenantId, ...(jobId && { id: jobId }) }, createdAt: MoreThan(new Date(from.getTime() - 1)) },
      relations: { job: true },
      select: {
        id: true,
        status: true,
        stageReached: true,
        hiredAt: true,
        source: true,
        offer: true as any,
        createdAt: true,
        job: { id: true, title: true, status: true },
      },
    });
    const [interviews, topSkills, requisitionAging] = await Promise.all([
      this.interviews(tenantId, from, jobId),
      this.topSkills(tenantId, jobId),
      this.requisitionAging(tenantId),
    ]);
    return {
      from: day(from),
      days,
      funnel: this.funnel(applications),
      closed: {
        rejected: applications.filter((a) => a.status === ApplicationStatus.REJECTED).length,
        withdrawn: applications.filter((a) => a.status === ApplicationStatus.WITHDRAWN).length,
      },
      trend: this.trend(applications, from, days),
      sources: this.group(applications, (a) => a.source).map(([source, list]) => ({
        source,
        ...this.outcome(list),
        share: percent(list.length, applications.length),
      })),
      jobs: this.group(applications, (a) => a.job.id).map(([id, list]) => ({
        jobId: id,
        title: list[0].job.title,
        status: list[0].job.status,
        ...this.outcome(list),
      })),
      timeToHire: this.timeToHire(applications),
      offers: this.offers(applications),
      interviews,
      topSkills,
      requisitionAging,
    };
  }

  private funnel(applications: Application[]) {
    const counts = PIPELINE.map((_, i) => applications.filter((a) => reached(a) >= i).length);
    return PIPELINE.map((stage, i) => ({
      stage,
      count: counts[i],
      /** Share of the previous stage that got this far. */
      conversion: i ? percent(counts[i], counts[i - 1]) : null,
    }));
  }

  private trend(applications: Application[], from: Date, days: number) {
    const counts = new Map<string, number>();
    for (const { createdAt } of applications) {
      counts.set(day(createdAt), (counts.get(day(createdAt)) || 0) + 1);
    }
    return Array.from({ length: days }, (_, i) => {
      const date = day(new Date(from.getTime() + i * DAY));
      return { date, count: counts.get(date) || 0 };
    });
  }

  private group(applications: Application[], key: (a: Application) => string) {
    const groups = new Map<string, Application[]>();
    for (const a of applications) groups.set(key(a), [...(groups.get(key(a)) || []), a]);
    return [...groups].sort(([, a], [, b]) => b.length - a.length);
  }

  private outcome(applications: Application[]) {
    const past = (stage: ApplicationStatus) =>
      applications.filter((a) => reached(a) >= PIPELINE.indexOf(stage)).length;
    return {
      applications: applications.length,
      interviewed: past(ApplicationStatus.INTERVIEW),
      offered: past(ApplicationStatus.OFFER),
      hired: past(ApplicationStatus.HIRED),
    };
  }

  private timeToHire(applications: Application[]) {
    const days = applications
      .filter((a) => a.hiredAt && reached(a) === HIRED)
      .map((a) => Math.max(0, Math.floor((a.hiredAt.getTime() - a.createdAt.getTime()) / DAY)))
      .sort((a, b) => a - b);
    const { length } = days;
    if (!length) return { hires: 0, averageDays: null, medianDays: null };
    const middle = Math.floor(length / 2);
    return {
      hires: length,
      averageDays: Math.round(days.reduce((a, b) => a + b, 0) / length),
      medianDays: length % 2 ? days[middle] : (days[middle - 1] + days[middle]) / 2,
    };
  }

  private offers(applications: Application[]) {
    const offers = applications.map((a) => a.offer).filter(Boolean);
    const accepted = offers.filter((o) => o.response === 'accepted').length;
    const declined = offers.filter((o) => o.response === 'declined').length;
    return {
      sent: offers.length,
      accepted,
      declined,
      waiting: offers.length - accepted - declined,
      acceptanceRate: percent(accepted, accepted + declined),
    };
  }

  private async interviews(tenantId: string, from: Date, jobId?: string) {
    const interviews = await this.dataSource.manager.find(Interview, {
      where: {
        application: { job: { tenantId, ...(jobId && { id: jobId }) } },
        scheduledAt: MoreThan(from),
      },
      loadEagerRelations: false,
    });
    const count = (...statuses: InterviewStatus[]) =>
      interviews.filter((i) => statuses.includes(i.status)).length;
    const ratings = interviews.map((i) => i.feedback?.rating).filter(Boolean);
    return {
      total: interviews.length,
      planned: count(InterviewStatus.SCHEDULED, InterviewStatus.CONFIRMED, InterviewStatus.RESCHEDULED),
      completed: count(InterviewStatus.COMPLETED),
      cancelled: count(InterviewStatus.CANCELLED),
      averageRating: ratings.length
        ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
        : null,
    };
  }

  private topSkills(tenantId: string, jobId?: string): Promise<{ skill: string; count: number }[]> {
    return this.dataSource.query(
      `SELECT MIN(skill) AS skill, COUNT(DISTINCT c.id)::int AS count
         FROM candidates c, jsonb_array_elements_text(COALESCE(c.skills, '[]')::jsonb) skill
        WHERE c."tenantId" = $1
          AND ($2::text IS NULL OR EXISTS (
                SELECT 1 FROM applications a WHERE a."candidateId" = c.id AND a."jobId"::text = $2))
        GROUP BY LOWER(skill) ORDER BY count DESC, skill LIMIT 10`,
      [tenantId, jobId || null],
    );
  }

  private async requisitionAging(tenantId: string) {
    const open = await this.dataSource.manager.find(JobRequisition, {
      where: {
        tenantId,
        status: In([RequisitionStatus.APPROVED, RequisitionStatus.POSTED, RequisitionStatus.ACTIVE_HIRING]),
      },
      select: { id: true, approvedAt: true },
    });
    const ages = open.map((r) => Math.floor((Date.now() - r.approvedAt.getTime()) / DAY));
    return AGE_BUCKETS.map(({ range, upTo }, i) => ({
      range,
      count: ages.filter((age) => age <= upTo && (!i || age > AGE_BUCKETS[i - 1].upTo)).length,
    }));
  }
}
