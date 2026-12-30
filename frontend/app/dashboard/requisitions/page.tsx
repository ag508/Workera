'use client';

import { useQuery } from '@tanstack/react-query';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Load, PageHeader, Pages, RowLink, Status, Table, Tabs } from '@/components/ui/display';
import { SearchBox } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import { formatDay, plural, words } from '@/lib/format';
import { REQUISITION } from '@/lib/labels';
import { useParam } from '@/lib/query';
import { useCan } from '@/lib/session';

const VIEWS: Record<string, { label: string; status: string }> = {
  all: { label: 'All', status: '' },
  drafts: { label: 'Drafts', status: 'DRAFT,REJECTED' },
  approval: { label: 'In approval', status: 'PENDING_APPROVAL' },
  open: { label: 'Approved and hiring', status: 'APPROVED,POSTED,ACTIVE_HIRING,ON_HOLD' },
  done: { label: 'Done', status: 'FILLED,CANCELLED,CLOSED' },
};

export default function RequisitionsPage() {
  const can = useCan();
  const [view, setView] = useParam('view', 'all');
  const [search, setSearch] = useParam('q');
  const [page, setPage] = useParam('page', '1');
  const stats = useQuery({ queryKey: ['requisitions', 'stats'], queryFn: team.requisitions.stats });
  const queue = useQuery({ queryKey: ['requisitions', 'queue'], queryFn: team.requisitions.queue });
  const filters = { status: VIEWS[view]?.status, search, page: Number(page), limit: 25 };
  const query = useQuery({ queryKey: ['requisitions', 'list', filters], queryFn: () => team.requisitions.list(filters), enabled: view !== 'me', placeholderData: (old) => old });
  const s = stats.data;

  return (
    <>
      <PageHeader
        title="Requisitions"
        note={s && <span>{plural(s.openPositions, 'open position')}, {s.filledThisMonth} filled this month{s.avgDaysToFill !== null && `, ${plural(Math.round(s.avgDaysToFill), 'day')} to fill on average`}</span>}
      >
        <ButtonLink look="secondary" href="/dashboard/requisitions/budget">Budget</ButtonLink>
        {can.write && <ButtonLink href="/dashboard/requisitions/new">Request headcount</ButtonLink>}
      </PageHeader>
      <Tabs value={view} onChange={setView} items={[{ value: 'me', label: 'Waiting for you', count: queue.data?.length }, ...Object.entries(VIEWS).map(([value, v]) => ({ value, label: v.label }))]} />
      {view === 'me' ? (
        <Load query={queue} empty={(d) => !d.length && <Empty title="Nothing waits for you">Requests you have to approve appear here and in your notifications.</Empty>}>
          {(items) => (
            <Table head={['Position', 'Requested by', 'Your step', 'Due']}>
              {items.map(({ requisition: r, approval, slaStatus }) => (
                <tr key={approval.id}>
                  <td><RowLink href={`/dashboard/requisitions/${r.id}`} sub={r.requisitionNumber}>{r.jobTitle}</RowLink></td>
                  <td>{r.hiringManagerName}</td>
                  <td>Level {approval.approvalLevel} of {(r as unknown as { totalApprovalLevels: number }).totalApprovalLevels}</td>
                  <td className="whitespace-nowrap">{approval.dueDate && formatDay(approval.dueDate)} {slaStatus === 'OVERDUE' ? <Status tone="bad">Overdue</Status> : slaStatus === 'WARNING' && <Status tone="warning">Due soon</Status>}</td>
                </tr>
              ))}
            </Table>
          )}
        </Load>
      ) : (
        <>
          <SearchBox className="mb-4" value={search} onSearch={setSearch} placeholder="Find by title or number" />
          <Load query={query} empty={(d) => !d.data.length && (search || view !== 'all' ? <Empty title="No requisition matches" /> : <Empty title="No requisitions yet" action={can.write && <ButtonLink href="/dashboard/requisitions/new">Request headcount</ButtonLink>}>Ask for a position, get it approved, and the job is drafted for you.</Empty>)}>
            {({ data, meta }) => (
              <>
                <Table head={['Position', 'Department', 'Hiring manager', { label: 'Hired', right: true }, 'Priority', 'Status', 'Start']}>
                  {data.map((r) => (
                    <tr key={r.id}>
                      <td><RowLink href={`/dashboard/requisitions/${r.id}`} sub={r.requisitionNumber}>{r.jobTitle}</RowLink></td>
                      <td>{r.department?.name}</td>
                      <td>{r.hiringManagerName}</td>
                      <td className="tabular text-right">{r.headcountFilled} of {r.headcount}</td>
                      <td>{words(r.priority)}</td>
                      <td><Status tone={REQUISITION[r.status].tone}>{REQUISITION[r.status].label}</Status></td>
                      <td className="whitespace-nowrap">{formatDay(r.targetStartDate)}</td>
                    </tr>
                  ))}
                </Table>
                <Pages page={meta.page} total={meta.totalPages} onChange={setPage} />
              </>
            )}
          </Load>
        </>
      )}
    </>
  );
}
