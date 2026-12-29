'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PipelineRibbon } from '@/components/brand/ribbon';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Load, PageHeader, Section, Status } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import type { Interview } from '@/lib/api/types';
import { daysFromNow, formatAgo, formatDay, formatTime, fullName, isPast, plural } from '@/lib/format';
import { INTERVIEW_TYPE } from '@/lib/labels';
import { useCan, useMe } from '@/lib/session';

const isOpen = (i: Interview) => !['completed', 'cancelled'].includes(i.status);
const isOver = (i: Interview) => isPast(i.scheduledAt, i.durationMinutes);

export default function OverviewPage() {
  const can = useCan();
  const me = useMe().data;
  const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: team.analytics.dashboard });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list });
  const interviews = useQuery({ queryKey: ['interviews'], queryFn: team.interviews.list });
  const activity = useQuery({ queryKey: ['activity'], queryFn: () => team.activity({ limit: 8 }) });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader title={me?.firstName ? `${greeting}, ${me.firstName}` : 'Overview'} tab="Dashboard" />
      <Load query={dashboard} rows={2}>
        {(d) => {
          const counts = Object.fromEntries(d.stages.map((s) => [s.status, s.count]));
          return d.totalJobs === 0 ? (
            <Empty title="Start with a job" action={can.write && <><ButtonLink href="/dashboard/jobs/new">Create a job</ButtonLink><ButtonLink look="secondary" href="/dashboard/requisitions/new">Request headcount first</ButtonLink></>}>
              Publish it and it appears on your careers page. Everyone who applies then moves through your pipeline here.
            </Empty>
          ) : (
            <>
              <PipelineRibbon counts={counts} href={(stage) => `/dashboard/applications?status=${stage}`} />
              <p className="mt-3 text-slate">
                {plural(d.newApplications, 'new application')} this month, for {plural(d.activeJobs, 'open job')}.
              </p>
            </>
          );
        }}
      </Load>

      <div className="mt-11 grid gap-x-14 gap-y-11 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-11">
          <NeedsYou interviews={interviews.data} waiting={dashboard.data?.stages.find((s) => s.status === 'applied')?.count} />
          <Section title="Open jobs" action={<ButtonLink look="quiet" size="sm" href="/dashboard/jobs">All jobs</ButtonLink>}>
            <Load query={jobs}>
              {(all) => {
                const open = all.filter((j) => j.status === 'posted').sort((a, b) => (b.applicantCount || 0) - (a.applicantCount || 0));
                const most = Math.max(1, ...open.map((j) => j.applicantCount || 0));
                return open.length ? (
                  <ul className="divide-y divide-line border-y border-line">
                    {open.slice(0, 6).map((job) => (
                      <li key={job.id}>
                        <Link href={`/dashboard/jobs/${job.id}`} className="grid grid-cols-[minmax(0,1fr)_7rem_5.5rem] items-center gap-4 py-3 hover:bg-mist/60">
                          <span className="min-w-0"><span className="block truncate font-semibold">{job.title}</span><span className="block truncate text-slate">{job.location || 'No location'}</span></span>
                          <span className="h-1.5 rounded-full bg-mist" aria-hidden><span className="block h-full rounded-full bg-green" style={{ width: `${(100 * (job.applicantCount || 0)) / most}%` }} /></span>
                          <span className="tabular text-right text-slate">{plural(job.applicantCount || 0, 'applicant')}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-slate">No job is open right now.</p>;
              }}
            </Load>
          </Section>
        </div>
        <div className="grid content-start gap-11">
          <Section title="Next interviews" action={<ButtonLink look="quiet" size="sm" href="/dashboard/interviews">All interviews</ButtonLink>}>
            <Load query={interviews} rows={3}>
              {(all) => {
                const next = all.filter((i) => isOpen(i) && !isOver(i)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)).slice(0, 5);
                return next.length ? (
                  <ul className="grid gap-4">
                    {next.map((i) => {
                      const days = daysFromNow(i.scheduledAt);
                      return (
                        <li key={i.id} className="flex gap-4">
                          <span className="w-20 shrink-0"><span className="block font-semibold">{days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : formatDay(i.scheduledAt)}</span><span className="tabular block text-slate">{formatTime(i.scheduledAt)}</span></span>
                          <span className="min-w-0"><Link href={`/dashboard/applications/${i.applicationId}`} className="font-semibold hover:underline">{fullName(i.application?.candidate)}</Link><span className="block text-slate">{INTERVIEW_TYPE[i.type]} for {i.application?.job?.title}</span></span>
                        </li>
                      );
                    })}
                  </ul>
                ) : <p className="text-slate">No interview is planned.</p>;
              }}
            </Load>
          </Section>
          <Section title="Latest">
            <Load query={activity} rows={5}>
              {({ activities }) => activities.length ? (
                <ul className="grid gap-3">
                  {activities.map((a) => <li key={a.id} className="flex justify-between gap-4"><span>{a.description}</span><time className="shrink-0 text-xs leading-5 text-slate" dateTime={a.createdAt}>{formatAgo(a.createdAt)}</time></li>)}
                </ul>
              ) : <p className="text-slate">What you and your team do shows up here.</p>}
            </Load>
          </Section>
        </div>
      </div>
    </>
  );
}

function NeedsYou({ interviews = [], waiting = 0 }: { interviews?: Interview[]; waiting?: number }) {
  const me = useMe().data;
  const queue = useQuery({ queryKey: ['requisitions', 'queue'], queryFn: team.requisitions.queue });
  const unread = useQuery({ queryKey: ['messages', 'unread'], queryFn: team.messages.unread });
  const offers = useQuery({ queryKey: ['applications', 'offers'], queryFn: () => team.applications.list({ status: 'offer', limit: 50 }) });

  const items: { key: string; href: string; what: ReactNode; about: string; flag?: ReactNode }[] = [
    ...(queue.data || []).map(({ requisition, slaStatus, approval }) => ({
      key: approval.id,
      href: `/dashboard/requisitions/${requisition.id}`,
      what: `Decide on ${requisition.jobTitle}`,
      about: `${requisition.requisitionNumber}, requested by ${requisition.hiringManagerName}`,
      flag: slaStatus === 'OVERDUE' ? <Status tone="bad">Overdue</Status> : slaStatus === 'WARNING' ? <Status tone="warning">Due soon</Status> : null,
    })),
    ...interviews
      .filter((i) => isOpen(i) && isOver(i) && (!i.interviewerId || i.interviewerId === me?.id))
      .map((i) => ({ key: i.id, href: `/dashboard/applications/${i.applicationId}`, what: `Give feedback on ${fullName(i.application?.candidate)}`, about: `Interviewed ${formatDay(i.scheduledAt)} for ${i.application?.job?.title}` })),
    ...(offers.data?.data || [])
      .filter((a) => a.offer && !a.offer.response && daysFromNow(a.offer.responseDeadline) < 3)
      .map((a) => ({ key: a.id, href: `/dashboard/applications/${a.id}`, what: `Follow up on the offer to ${fullName(a.candidate)}`, about: `Answer due ${formatDay(a.offer!.responseDeadline)}` })),
    ...(unread.data?.count ? [{ key: 'inbox', href: '/dashboard/inbox', what: `Read ${plural(unread.data.count, 'new message')}`, about: 'From candidates and colleagues' }] : []),
    ...(waiting ? [{ key: 'applied', href: '/dashboard/applications?status=applied', what: `Review ${plural(waiting, 'new applicant')}`, about: 'Not looked at yet' }] : []),
  ];

  return (
    <Section title="Needs you">
      <Load query={queue} rows={3}>
        {() => items.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {items.slice(0, 8).map((item) => (
              <li key={item.key}>
                <Link href={item.href} className="flex items-center justify-between gap-4 py-3 hover:bg-mist/60">
                  <span><span className="block font-semibold">{item.what}</span><span className="block text-slate">{item.about}</span></span>
                  {item.flag}
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="text-slate">You are up to date. Approvals, feedback and replies that wait for you are listed here.</p>}
      </Load>
    </Section>
  );
}
