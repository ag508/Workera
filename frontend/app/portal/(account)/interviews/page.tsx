'use client';

import { useQuery } from '@tanstack/react-query';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Load, PageHeader, Section, Status } from '@/components/ui/display';
import { portal } from '@/lib/api/portal';
import type { MyInterview } from '@/lib/api/types';
import { formatTime, formatWeekday, isPast } from '@/lib/format';
import { INTERVIEW, INTERVIEW_TYPE } from '@/lib/labels';

export default function MyInterviewsPage() {
  const query = useQuery({ queryKey: ['my-interviews'], queryFn: portal.interviews });
  return (
    <>
      <PageHeader title="Your interviews" note="Times are shown in your own time zone." />
      <Load query={query} empty={(d) => !d.length && <Empty title="No interviews yet">When a company invites you, the time and the link are here and in your email.</Empty>}>
        {(all) => {
          const isNext = (i: MyInterview) => !['completed', 'cancelled'].includes(i.status) && !isPast(i.scheduledAt, i.durationMinutes);
          const next = all.filter(isNext).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
          const past = all.filter((i) => !isNext(i)).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
          return <div className="grid gap-10">{next.length > 0 && <Section title="Coming up"><List items={next} join /></Section>}{past.length > 0 && <Section title="Past"><List items={past} /></Section>}</div>;
        }}
      </Load>
    </>
  );
}

function List({ items, join }: { items: MyInterview[]; join?: boolean }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div>
            <p className="text-base font-semibold">{formatWeekday(i.scheduledAt)}, {formatTime(i.scheduledAt)}</p>
            <p className="text-slate">{INTERVIEW_TYPE[i.type]} for {i.jobTitle}, {i.durationMinutes} minutes{i.interviewerName && ` with ${i.interviewerName}`}</p>
            {i.location && <p className="text-slate">{i.location}</p>}
          </div>
          <div className="flex items-center gap-3"><Status tone={INTERVIEW[i.status].tone}>{INTERVIEW[i.status].label}</Status>{join && i.meetingLink && <ButtonLink href={i.meetingLink} external>Join</ButtonLink>}</div>
        </li>
      ))}
    </ul>
  );
}
