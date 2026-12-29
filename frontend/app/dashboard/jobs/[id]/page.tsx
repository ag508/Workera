'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { StageMark } from '@/components/brand/ribbon';
import { Applicants } from '@/components/domain/applicants';
import { FormEditor } from '@/components/domain/form-editor';
import { JobForm } from '@/components/domain/job-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyLine } from '@/components/ui/copy';
import { Empty, Facts, Load, PageHeader, Prose, RowLink, Section, Status, Table, Tabs, Tags } from '@/components/ui/display';
import { Form, Textarea } from '@/components/ui/form';
import { Confirm, Menu } from '@/components/ui/overlay';
import { API_URL, request } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import type { ApplicationStatus, Job } from '@/lib/api/types';
import { formatDay, formatSalary, plural, words } from '@/lib/format';
import { EMPLOYMENT, JOB, WORK_MODEL } from '@/lib/labels';
import { useAction, useParam } from '@/lib/query';
import { useCan } from '@/lib/session';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ['jobs', id], queryFn: () => team.jobs.get(id) });
  return <Load query={query} rows={6}>{(job) => <Detail job={job} />}</Load>;
}

function Detail({ job }: { job: Job }) {
  const can = useCan();
  const router = useRouter();
  const [tab, setTab] = useParam('tab', 'applicants');
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const company = useQuery({ queryKey: ['company'], queryFn: team.company.get });
  const publish = useAction(() => team.jobs.publish(job.id), { done: 'Published on your careers page' });
  const close = useAction(() => team.jobs.close(job.id), { done: 'Closed. Nobody can apply any more.' });
  const save = useAction((body: object) => team.jobs.update(job.id, body), { done: 'Job saved', quiet: true });
  const duplicate = useAction(() => team.jobs.duplicate(job.id), { done: 'Copied as a new draft', then: (copy) => router.push(`/dashboard/jobs/${copy.id}?tab=description`) });
  const remove = useAction(() => team.jobs.remove(job.id), { done: 'Job deleted', then: () => router.replace('/dashboard/jobs') });
  const path = company.data && `/careers/${company.data.slug}/jobs/${job.id}`;

  return (
    <>
      <PageHeader
        back={{ href: '/dashboard/jobs', label: 'Jobs' }}
        title={job.title}
        note={
          <>
            <Status tone={JOB[job.status].tone}>{JOB[job.status].label}</Status>
            {[job.department, job.location].filter(Boolean).map((t) => <span key={t}>{t}</span>)}
            {job.requisitionId && <Link className="font-semibold text-forest hover:underline" href={`/dashboard/requisitions/${job.requisitionId}`}>Requisition</Link>}
          </>
        }
      >
        {job.status === 'posted' && path && <ButtonLink look="secondary" href={path} external>View as a candidate</ButtonLink>}
        {can.write && (
          <>
            {job.status !== 'posted' && <Button busy={publish.isPending} onClick={() => publish.mutate()}>{job.status === 'draft' ? 'Publish' : 'Publish again'}</Button>}
            {job.status === 'posted' && (
              <Confirm title="Close this job?" body="It leaves your careers page and nobody can apply any more. The applicants stay, and you can publish it again." confirm="Close job" onConfirm={() => close.mutateAsync()} trigger={(open) => <Button look="secondary" onClick={open}>Close</Button>} />
            )}
            <Menu trigger={<Button look="secondary">More</Button>} items={[
              { label: 'Edit', onSelect: () => { setTab('description'); setEditing(true); } },
              { label: 'Duplicate', onSelect: () => duplicate.mutate() },
              { label: 'Delete', danger: true, onSelect: () => setDeleting(true) },
            ]} />
          </>
        )}
      </PageHeader>
      <Confirm open={deleting} onClose={() => setDeleting(false)} title={`Delete ${job.title}?`} body="This removes the job and every application to it for good. Close the job instead if you want to keep them." confirm="Delete job" onConfirm={() => remove.mutateAsync()} />

      <Tabs value={tab} onChange={setTab} items={[
        { value: 'applicants', label: 'Applicants' },
        { value: 'fit', label: 'Best fit' },
        { value: 'description', label: 'Description' },
        ...(can.write ? [{ value: 'form', label: 'Application form' }] : []),
        { value: 'promote', label: 'Promote' },
      ]} />

      {tab === 'applicants' && <Applicants jobId={job.id} />}
      {tab === 'fit' && <BestFit job={job} />}
      {tab === 'description' && (editing ? (
        <>
          <JobForm job={job} submit="Save job" onSave={async (fields) => { await save.mutateAsync(fields); setEditing(false); }} />
          <Button look="quiet" className="mt-3 -ml-4" onClick={() => setEditing(false)}>Discard changes</Button>
        </>
      ) : (
        <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
          <div className="grid content-start gap-7">
            <Prose>{job.description}</Prose>
            {!!job.requirements?.length && <Section title="Requirements"><ul className="grid max-w-[68ch] list-disc gap-1 pl-5 text-base marker:text-green">{job.requirements.map((r, i) => <li key={i}>{r}</li>)}</ul></Section>}
          </div>
          <div className="grid content-start gap-6">
            <Facts className="sm:grid-cols-1" items={[
              ['Salary', formatSalary(job)], ['Employment', job.employmentType && EMPLOYMENT[job.employmentType]], ['Work model', job.workModel && (WORK_MODEL[job.workModel.toLowerCase()] || job.workModel)],
              ['Experience', job.experienceMinYears != null && `${job.experienceMinYears}${job.experienceMaxYears ? ` to ${job.experienceMaxYears}` : ' or more'} years`],
              ['Published', job.postedAt && formatDay(job.postedAt)], ['Viewed', plural(job.viewCount, 'time')], ['Skills', job.skills?.length ? <Tags values={job.skills} /> : null],
            ]} />
            {can.write && <div><Button look="secondary" onClick={() => setEditing(true)}>Edit</Button></div>}
          </div>
        </div>
      ))}
      {tab === 'form' && <JobFormTab job={job} />}
      {tab === 'promote' && (
        job.status !== 'posted' ? <Empty title="Publish the job first">Links work once the job is on your careers page.</Empty> : company.data && path && (
          <div className="grid max-w-3xl gap-10">
            <Section title="Links that remember where people came from" note="Use one per place. Analytics then shows which place brings applicants, interviews and hires.">
              <div className="divide-y divide-line border-y border-line">
                {['linkedin', 'indeed', 'facebook', 'newsletter', 'referral'].map((source) => <CopyLine key={source} label={source === 'linkedin' ? 'LinkedIn' : words(source)} value={`${location.origin}${path}?source=${source}`} />)}
              </div>
            </Section>
            <Section title="Job boards" note="Indeed and most job aggregators read this address by themselves. Register it there once; it always lists your open jobs.">
              <div className="border-y border-line"><CopyLine label="Feed of all open jobs" value={`${API_URL}/integrations/jobs/feed/${company.data.slug}?source=indeed`} /></div>
            </Section>
          </div>
        )
      )}
    </>
  );
}

interface Ranked { totalApplicants: number; llmRanked: number; results: { applicationId: string; candidateName: string; location?: string; skills: string[]; status: ApplicationStatus; matchScore: number; reasoning?: string }[] }

function BestFit({ job }: { job: Job }) {
  const rank = useAction((prompt: string) => request<Ranked>(`/jobs/${job.id}/applicants/ai-search`, { as: 'team', method: 'POST', body: { prompt: prompt || undefined, topN: 10 } }), { quiet: true });
  return (
    <div className="grid gap-8">
      <Form className="max-w-2xl" submit="Rank applicants" onSubmit={(v) => rank.mutateAsync(v.prompt)}>
        <Textarea label="What matters most for this job?" name="prompt" optional rows={3} hint="Applicants are compared with the job's skills and experience. When AI is connected, it also weighs what you write here." />
      </Form>
      {rank.data && (rank.data.results.length ? (
        <>
          {!rank.data.llmRanked && <p className="text-slate">Ranked by skills, experience and place, without AI.</p>}
          <Table head={['Name', { label: 'Fit', right: true }, 'Why', 'Stage']}>
            {rank.data.results.map((r) => (
              <tr key={r.applicationId} className="align-top">
                <td><RowLink href={`/dashboard/applications/${r.applicationId}`} sub={r.location}>{r.candidateName}</RowLink></td>
                <td className="tabular text-right font-semibold">{Math.round(r.matchScore)}%</td>
                <td className="max-w-md">{r.reasoning || <Tags values={r.skills} limit={5} />}</td>
                <td><StageMark status={r.status} /></td>
              </tr>
            ))}
          </Table>
        </>
      ) : <Empty title={rank.data.totalApplicants ? 'No applicant meets the basics of this job' : 'Nobody has applied yet'}>{!!rank.data.totalApplicants && 'Check the years of experience and skills in the description, or look through everyone under Applicants.'}</Empty>)}
    </div>
  );
}

function JobFormTab({ job }: { job: Job }) {
  const forms = useQuery({ queryKey: ['forms'], queryFn: team.forms.list });
  const create = useAction(() => team.forms.forJob(job.id), { done: 'This job now has its own form' });
  return (
    <Load query={forms}>
      {(all) => {
        const own = all.find((f) => f.jobId === job.id && f.isActive);
        return own ? <FormEditor key={own.id} form={own} /> : (
          <Empty title="This job uses the standard form" action={<Button busy={create.isPending} onClick={() => create.mutate()}>Change it for this job</Button>}>
            The standard form is under <Link className="font-semibold text-forest hover:underline" href="/dashboard/settings?tab=form">Settings</Link>.
          </Empty>
        );
      }}
    </Load>
  );
}
