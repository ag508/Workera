'use client';

import { useQuery } from '@tanstack/react-query';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Load, PageHeader, RowLink, Status, Table, Tabs } from '@/components/ui/display';
import { SearchBox } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import { formatDay } from '@/lib/format';
import { EMPLOYMENT, JOB } from '@/lib/labels';
import { useParam } from '@/lib/query';
import { useCan } from '@/lib/session';

export default function JobsPage() {
  const can = useCan();
  const query = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list });
  const [status, setStatus] = useParam('status', 'posted');
  const [search, setSearch] = useParam('q');
  return (
    <>
      <PageHeader title="Jobs">
        <ButtonLink look="secondary" href="/dashboard/applications">All applicants</ButtonLink>
        {can.write && <ButtonLink href="/dashboard/jobs/new">New job</ButtonLink>}
      </PageHeader>
      <Load query={query} empty={(all) => !all.length && <Empty title="No jobs yet" action={can.write && <ButtonLink href="/dashboard/jobs/new">Create a job</ButtonLink>}>A job starts as a draft. Once published, it is on your careers page.</Empty>}>
        {(all) => {
          const needle = search.toLowerCase();
          const found = all.filter((j) => !needle || [j.title, j.department, j.location].some((t) => t?.toLowerCase().includes(needle)));
          const list = found.filter((j) => status === 'all' || j.status === status);
          return (
            <>
              <Tabs value={status} onChange={setStatus} items={[
                ...(['posted', 'draft', 'closed'] as const).map((s) => ({ value: s, label: { posted: 'Open', draft: 'Drafts', closed: 'Closed' }[s], count: found.filter((j) => j.status === s).length })),
                { value: 'all', label: 'All', count: found.length },
              ]} />
              <SearchBox className="mb-4" value={search} onSearch={setSearch} placeholder="Find by title, team or place" />
              {list.length ? (
                <Table head={['Job', 'Employment', { label: 'Applicants', right: true }, { label: 'Views', right: true }, 'Status', status === 'posted' ? 'Published' : 'Created']}>
                  {list.map((j) => (
                    <tr key={j.id}>
                      <td><RowLink href={`/dashboard/jobs/${j.id}`} sub={[j.department, j.location].filter(Boolean).join(', ')}>{j.title}</RowLink></td>
                      <td className="whitespace-nowrap">{j.employmentType && EMPLOYMENT[j.employmentType]}</td>
                      <td className="tabular text-right">{j.applicantCount || 0}</td>
                      <td className="tabular text-right">{j.viewCount}</td>
                      <td><Status tone={JOB[j.status].tone}>{JOB[j.status].label}</Status></td>
                      <td className="whitespace-nowrap">{formatDay(j.postedAt || j.createdAt)}</td>
                    </tr>
                  ))}
                </Table>
              ) : <Empty title="No job matches" />}
            </>
          );
        }}
      </Load>
    </>
  );
}
