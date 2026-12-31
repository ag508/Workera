'use client';

import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Bars, Trend } from '@/components/ui/chart';
import { Empty, Load, PageHeader, RowLink, Section, Table } from '@/components/ui/display';
import { Filter } from '@/components/ui/form';
import { save } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import type { Report } from '@/lib/api/types';
import { toCsv } from '@/lib/csv';
import { formatNumber, plural } from '@/lib/format';
import { APPLICATION_LABEL, sourceLabel } from '@/lib/labels';
import { useParam } from '@/lib/query';

const percent = (v: number | null) => (v === null ? null : `${Math.round(v)}%`);

export default function AnalyticsPage() {
  const [days, setDays] = useParam('days', '90');
  const [job, setJob] = useParam('job');
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list });
  const query = useQuery({ queryKey: ['report', days, job], queryFn: () => team.analytics.report(Number(days), job || undefined), placeholderData: (old) => old });
  return (
    <>
      <PageHeader title="Analytics">
        <Button look="quiet" disabled={!query.data} onClick={() => save(new Blob([toCsv(query.data!.jobs.map((j) => ({ ...j, jobId: undefined })))], { type: 'text/csv' }), 'workeon-jobs.csv')}>Export jobs as CSV</Button>
      </PageHeader>
      <div className="mb-8 flex flex-wrap gap-2">
        <Filter label="Period" value={days} onChange={setDays} choices={[{ value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '180', label: 'Last 6 months' }, { value: '365', label: 'Last 12 months' }]} />
        <Filter label="Job" value={job} onChange={setJob} choices={[{ value: '', label: 'Every job' }, ...(jobs.data || []).map((j) => ({ value: j.id, label: j.title }))]} />
      </div>
      <Load query={query} rows={6}>{(r) => <ReportView report={r} />}</Load>
    </>
  );
}

function Figure({ name, value, about }: { name: string; value: string | null; about: string }) {
  return (
    <div className="border-l-[3px] border-mint pl-4">
      <dt className="text-slate">{name}</dt>
      <dd><span className="font-display text-xl font-extrabold">{value ?? <span className="text-base font-medium text-slate">No data yet</span>}</span><span className="block text-xs text-slate">{about}</span></dd>
    </div>
  );
}

function ReportView({ report: r }: { report: Report }) {
  const applied = r.funnel[0]?.count || 0;
  if (!applied && !r.interviews.total && !r.timeToHire.hires) return <Empty title="Nothing to report for this period">Choose a longer period, or come back when people have applied.</Empty>;
  return (
    <div className="grid gap-12">
      <dl className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <Figure name="Time to hire" value={r.timeToHire.medianDays === null ? null : plural(Math.round(r.timeToHire.medianDays), 'day')} about={`Median of ${plural(r.timeToHire.hires, 'hire')}`} />
        <Figure name="Offers accepted" value={percent(r.offers.acceptanceRate)} about={`${r.offers.accepted} accepted, ${r.offers.declined} declined, ${r.offers.waiting} waiting`} />
        <Figure name="Interviews held" value={formatNumber(r.interviews.completed)} about={`${r.interviews.planned} planned, ${r.interviews.cancelled} cancelled`} />
        <Figure name="Average interview rating" value={r.interviews.averageRating === null ? null : `${r.interviews.averageRating.toFixed(1)} of 5`} about="From interviewers' feedback" />
      </dl>
      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <Section title="How far applicants get" note="Everyone who applied in this period, counted at each stage they reached.">
          <Bars rows={r.funnel.map((f, i) => ({ label: APPLICATION_LABEL[f.stage], value: f.count, note: i && f.conversion !== null ? `${Math.round(f.conversion)}% of the stage before` : undefined }))} />
          <p className="mt-4 text-slate">{r.closed.rejected} rejected, {r.closed.withdrawn} withdrew.</p>
        </Section>
        <Section title="New applications"><Trend points={r.trend} unit={(n) => plural(n, 'application')} /></Section>
      </div>
      <Section title="Where they came from" note="Use the links under a job's Promote tab to tell places apart.">
        <Table head={['Source', { label: 'Applications', right: true }, { label: 'Share', right: true }, { label: 'Interviewed', right: true }, { label: 'Offered', right: true }, { label: 'Hired', right: true }]}>
          {r.sources.map((s) => <tr key={s.source}><td className="font-semibold">{sourceLabel(s.source)}</td>{[s.applications, percent(s.share), s.interviewed, s.offered, s.hired].map((v, i) => <td key={i} className="tabular text-right">{v}</td>)}</tr>)}
        </Table>
      </Section>
      <Section title="By job">
        <Table head={['Job', { label: 'Applications', right: true }, { label: 'Interviewed', right: true }, { label: 'Offered', right: true }, { label: 'Hired', right: true }]}>
          {r.jobs.map((j) => <tr key={j.jobId}><td><RowLink href={`/dashboard/jobs/${j.jobId}`}>{j.title}</RowLink></td>{[j.applications, j.interviewed, j.offered, j.hired].map((v, i) => <td key={i} className="tabular text-right">{v}</td>)}</tr>)}
        </Table>
      </Section>
      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        {r.topSkills.length > 0 && <Section title="Most common skills"><Bars rows={r.topSkills.slice(0, 10).map((s) => ({ label: s.skill, value: s.count }))} /></Section>}
        {r.requisitionAging.some((a) => a.count) && <Section title="Age of open requisitions"><Bars rows={r.requisitionAging.map((a) => ({ label: /day/.test(a.range) ? a.range : `${a.range} days`, value: a.count }))} /></Section>}
      </div>
    </div>
  );
}
