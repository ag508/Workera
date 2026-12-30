'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StageMark } from '@/components/brand/ribbon';
import { WaitingApplications } from '@/components/domain/job-boards';
import { Button } from '@/components/ui/button';
import { Empty, Load, Pages, RowLink, Table } from '@/components/ui/display';
import { Filter, SearchBox } from '@/components/ui/form';
import { Menu } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { ApplicationStatus } from '@/lib/api/types';
import { formatDay, fullName, plural } from '@/lib/format';
import { APPLICATION_LABEL, SOURCE_CHOICES, sourceLabel } from '@/lib/labels';
import { choices } from '@/lib/forms';
import { useAction, useParam } from '@/lib/query';
import { useCan } from '@/lib/session';

const PAGE = 25;

/** The people who applied, for one job or for all of them. */
export function Applicants({ jobId: fixedJob }: { jobId?: string }) {
  const can = useCan();
  const [status, setStatus] = useParam('status');
  const [search, setSearch] = useParam('q');
  const [job, setJob] = useParam('job');
  const [source, setSource] = useParam('source');
  const [sort, setSort] = useParam('sort', 'newest');
  const [page, setPage] = useParam('page', '1');
  const [selected, setSelected] = useState<string[]>([]);
  const filters = { jobId: fixedJob || job, status, source, sort, search, page: Number(page), limit: PAGE };
  const query = useQuery({ queryKey: ['applications', filters], queryFn: () => team.applications.list(filters), placeholderData: (old) => old });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list, enabled: !fixedJob });
  const move = useAction(({ ids, to }: { ids: string[]; to: ApplicationStatus }) => team.applications.moveMany(ids, to), {
    done: (_, { ids, to }) => `${plural(ids.length, 'person', 'people')} moved to ${APPLICATION_LABEL[to]}`,
    then: () => setSelected([]),
  });

  const shown = query.data?.data || [];
  const picked = selected.filter((id) => shown.some((a) => a.id === id));

  return (
    <>
      <WaitingApplications />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox value={search} onSearch={setSearch} placeholder="Find by name or email" />
        <Filter label="Stage" value={status} onChange={setStatus} choices={[{ value: '', label: 'Every stage' }, ...choices(APPLICATION_LABEL)]} />
        {!fixedJob && <Filter label="Job" value={job} onChange={setJob} choices={[{ value: '', label: 'Every job' }, ...(jobs.data || []).map((j) => ({ value: j.id, label: j.title }))]} />}
        <Filter label="Came from" value={source} onChange={setSource} choices={[{ value: '', label: 'Every source' }, ...SOURCE_CHOICES.map((value) => ({ value, label: sourceLabel(value) }))]} />
        <Filter label="Order" value={sort} onChange={setSort} choices={[{ value: 'newest', label: 'Newest first' }, { value: 'match', label: 'Best match first' }]} />
        {picked.length > 0 && (
          <div className="ml-auto flex items-center gap-3">
            <span className="text-slate">{picked.length} selected</span>
            <Menu
              trigger={<Button size="sm" busy={move.isPending}>Move to</Button>}
              items={Object.entries(APPLICATION_LABEL)
                .filter(([value]) => value !== 'withdrawn' && value !== 'offer')
                .map(([value, label]) => ({ label, danger: value === 'rejected', onSelect: () => move.mutate({ ids: picked, to: value as ApplicationStatus }) }))}
            />
          </div>
        )}
      </div>
      <Load
        query={query}
        empty={(d) => d.data.length === 0 && (
          status || search || job || source
            ? <Empty title="No one matches these filters" action={<Button look="secondary" onClick={() => { setStatus(''); setSearch(''); setJob(''); setSource(''); }}>Show everyone</Button>} />
            : <Empty title="No applicants yet">People who apply on your careers page appear here. You can also add a candidate to a job from their profile.</Empty>
        )}
      >
        {({ data, total }) => (
          <>
            <Table
              head={[
                ...(can.write ? [{ label: 'Select', hide: true }] : []),
                'Name',
                ...(fixedJob ? [] : ['Job']),
                'Stage',
                { label: 'Match', right: true },
                'Came from',
                'Applied',
              ]}
            >
              {data.map((a) => (
                <tr key={a.id}>
                  {can.write && (
                    <td className="w-8">
                      <input type="checkbox" aria-label={`Select ${fullName(a.candidate)}`} className="size-4 cursor-pointer accent-forest" checked={picked.includes(a.id)} onChange={(e) => setSelected(e.target.checked ? [...picked, a.id] : picked.filter((id) => id !== a.id))} />
                    </td>
                  )}
                  <td><RowLink href={`/dashboard/applications/${a.id}`} sub={a.candidate?.location}>{fullName(a.candidate)}</RowLink></td>
                  {!fixedJob && <td>{a.job?.title}</td>}
                  <td><StageMark status={a.status} reached={a.stageReached} /></td>
                  <td className="tabular text-right">{a.matchScore === null ? <span className="text-slate">Not scored</span> : `${Math.round(a.matchScore)}%`}</td>
                  <td className="whitespace-nowrap">{sourceLabel(a.source)}</td>
                  <td className="whitespace-nowrap">{formatDay(a.createdAt)}</td>
                </tr>
              ))}
            </Table>
            <Pages page={Number(page)} total={Math.ceil(total / PAGE)} onChange={setPage} />
          </>
        )}
      </Load>
    </>
  );
}
