'use client';

import { useQuery } from '@tanstack/react-query';
import { useCompany } from '@/components/shell/portal-shell';
import { Button, ButtonLink } from '@/components/ui/button';
import { Load, PageHeader, RowLink, Section } from '@/components/ui/display';
import { portal } from '@/lib/api/portal';
import type { Job } from '@/lib/api/types';
import { useAction } from '@/lib/query';

export default function MyJobsPage() {
  const slug = useCompany().data?.slug;
  const saved = useQuery({ queryKey: ['saved'], queryFn: portal.saved.list });
  const fitting = useQuery({ queryKey: ['recommended'], queryFn: portal.recommended });
  const remove = useAction(portal.saved.remove, { done: 'Removed from saved jobs' });
  const title = (job: Job) => (slug && job.status === 'posted' ? <RowLink href={`/careers/${slug}/jobs/${job.id}`} sub={job.location}>{job.title}</RowLink> : <span><span className="block font-semibold">{job.title}</span>{job.status !== 'posted' && <span className="text-slate">Closed</span>}</span>);
  return (
    <>
      <PageHeader title="Jobs">{slug && <ButtonLink look="secondary" href={`/careers/${slug}`}>Browse all jobs</ButtonLink>}</PageHeader>
      <div className="grid gap-12">
        <Section title="Jobs that fit your skills">
          <Load query={fitting} empty={(d) => !d.length && <p className="text-slate">No open job matches yet. Add your skills to your profile to see more.</p>}>
            {(all) => <ul className="divide-y divide-line border-y border-line">{all.map(({ job, matchedSkills }) => <li key={job.id} className="flex flex-wrap items-center justify-between gap-4 py-4">{title(job)}<span className="text-slate">{matchedSkills.length ? `You know ${matchedSkills.slice(0, 4).join(', ')}` : ''}</span></li>)}</ul>}
          </Load>
        </Section>
        <Section title="Saved">
          <Load query={saved} empty={(d) => !d.savedJobs.length && <p className="text-slate">Choose &quot;Save&quot; on a job to keep it here.</p>}>
            {({ savedJobs }) => <ul className="divide-y divide-line border-y border-line">{savedJobs.map((job) => <li key={job.id} className="flex items-center justify-between gap-4 py-4">{title(job)}<Button size="sm" look="quiet" onClick={() => remove.mutate(job.id)}>Remove</Button></li>)}</ul>}
          </Load>
        </Section>
      </div>
    </>
  );
}
