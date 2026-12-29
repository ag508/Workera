'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { InterviewItem } from '@/components/domain/interview';
import { Empty, Load, PageHeader, Tabs } from '@/components/ui/display';
import { Checkbox } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import type { Interview } from '@/lib/api/types';
import { daysFromNow, formatWeekday, fullName, isPast } from '@/lib/format';
import { useParam } from '@/lib/query';
import { useMe } from '@/lib/session';

const day = (i: Interview) => {
  const days = daysFromNow(i.scheduledAt);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : formatWeekday(i.scheduledAt);
};

export default function InterviewsPage() {
  const [view, setView] = useParam('view', 'planned');
  const [mine, setMine] = useParam('mine');
  const me = useMe().data;
  const query = useQuery({ queryKey: ['interviews'], queryFn: team.interviews.list });
  return (
    <>
      <PageHeader title="Interviews"><Checkbox label="Only mine" checked={!!mine} onChange={(e) => setMine(e.target.checked ? '1' : '')} /></PageHeader>
      <Load query={query}>
        {(all) => {
          const visible = all.filter((i) => !mine || i.interviewerId === me?.id);
          const isPlanned = (i: Interview) => !['completed', 'cancelled'].includes(i.status);
          const over = (i: Interview) => isPast(i.scheduledAt, i.durationMinutes);
          const groups = {
            planned: visible.filter((i) => isPlanned(i) && !over(i)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
            feedback: visible.filter((i) => i.status !== 'cancelled' && over(i) && !i.feedback).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt)),
            past: visible.filter((i) => !isPlanned(i) || over(i)).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt)),
          };
          const list = groups[view as keyof typeof groups] || groups.planned;
          const days = [...new Set(list.map(day))];
          return (
            <>
              <Tabs value={view} onChange={setView} items={[
                { value: 'planned', label: 'Planned', count: groups.planned.length },
                { value: 'feedback', label: 'Waiting for feedback', count: groups.feedback.length },
                { value: 'past', label: 'Past', count: groups.past.length },
              ]} />
              {days.length === 0 && (
                <Empty title={view === 'planned' ? 'No interview is planned' : view === 'feedback' ? 'All feedback is in' : 'No interviews yet'}>
                  {view === 'planned' && 'Open an applicant and choose "Schedule interview". They get an invitation by email.'}
                </Empty>
              )}
              <div className="grid gap-9">
                {days.map((d) => (
                  <section key={d} className="grid gap-x-8 md:grid-cols-[11rem_minmax(0,1fr)]">
                    <h2 className="text-base md:pt-4">{d}</h2>
                    <div className="divide-y divide-line border-y border-line">
                      {list.filter((i) => day(i) === d).map((i) => (
                        <InterviewItem key={i.id} interview={i} who={<p><Link href={`/dashboard/applications/${i.applicationId}`} className="font-semibold hover:underline">{fullName(i.application?.candidate)}</Link> <span className="text-slate">for {i.application?.job?.title}</span></p>} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </>
          );
        }}
      </Load>
    </>
  );
}
