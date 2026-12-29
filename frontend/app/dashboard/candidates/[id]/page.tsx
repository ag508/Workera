'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { StageMark } from '@/components/brand/ribbon';
import { MessageDialog } from '@/components/domain/message-dialog';
import { ResumeView } from '@/components/domain/resume';
import { Button } from '@/components/ui/button';
import { Facts, Load, PageHeader, RowLink, Section, Status, Table, Tags } from '@/components/ui/display';
import { Form, Input, Select } from '@/components/ui/form';
import { Confirm, Dialog, Menu } from '@/components/ui/overlay';
import { save as saveFile, toUpload } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import type { Candidate } from '@/lib/api/types';
import { formatDay, fullName, splitList } from '@/lib/format';
import { useAction } from '@/lib/query';
import { useCan } from '@/lib/session';

export default function CandidatePage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ['candidates', id], queryFn: () => team.candidates.get(id) });
  return <Load query={query} rows={6}>{(c) => <Detail candidate={c} />}</Load>;
}

const web = (url: string | null) => (url && /^https?:\/\//i.test(url) ? <a href={url} target="_blank" rel="noreferrer" className="text-forest hover:underline">{url.replace(/^https?:\/\/(www\.)?/, '')}</a> : url);

function Detail({ candidate: c }: { candidate: Candidate }) {
  const can = useCan();
  const router = useRouter();
  const name = fullName(c);
  const [dialog, setDialog] = useState<'edit' | 'job' | 'resume' | 'message'>();
  const close = () => setDialog(undefined);
  const applications = useQuery({ queryKey: ['applications', { candidateId: c.id }], queryFn: () => team.applications.list({ candidateId: c.id, limit: 100 }) });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list });
  const update = useAction((body: object) => team.candidates.update(c.id, body), { done: 'Profile saved', quiet: true, then: close });
  const addToJob = useAction((jobId: string) => team.applications.add(c.id, jobId), { done: 'Added to the job', quiet: true, then: (a) => router.push(`/dashboard/applications/${a.id}`) });
  const addResume = useAction(async (file: File) => team.candidates.addResume(c.id, await toUpload(file)), { done: 'Resume added', quiet: true, then: close });
  const exportData = useAction(() => team.candidates.exportData(c.id), { then: (data) => saveFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${name}.json`) });
  const erase = useAction(() => team.candidates.erase(c.id), { done: 'Candidate deleted', then: () => router.replace('/dashboard/candidates') });
  const taken = new Set(applications.data?.data.map((a) => a.jobId));
  const free = (jobs.data || []).filter((j) => j.status === 'posted' && !taken.has(j.id));

  return (
    <>
      <PageHeader back={{ href: '/dashboard/candidates', label: 'Candidates' }} title={name} note={<>{c.location && <span>{c.location}</span>}<span>Added {formatDay(c.createdAt)}</span>{c.emailOptOut && <Status>No campaign emails</Status>}</>}>
        {can.write && (
          <>
            <Button onClick={() => setDialog('job')}>Add to a job</Button>
            <Button look="secondary" onClick={() => setDialog('message')}>Message</Button>
            <Menu trigger={<Button look="secondary">More</Button>} items={[
              { label: 'Edit profile', onSelect: () => setDialog('edit') },
              { label: 'Add a resume', onSelect: () => setDialog('resume') },
              { label: 'Export their data', hidden: !can.admin, onSelect: () => exportData.mutate() },
            ]} />
            {can.admin && <Confirm title={`Delete ${name}?`} body="Their profile, resumes, applications, interviews and messages are removed for good. Do this when they ask you to forget them." confirm="Delete for good" onConfirm={() => erase.mutateAsync()} trigger={(open) => <Button look="quiet" className="text-red hover:bg-red-tint" onClick={open}>Delete</Button>} />}
          </>
        )}
      </PageHeader>
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="grid content-start gap-10">
          <Section title="Applications">
            <Load query={applications} rows={2} empty={(d) => !d.data.length && <p className="text-slate">Not in any job yet.</p>}>
              {({ data }) => (
                <Table head={['Job', 'Stage', { label: 'Match', right: true }, 'Applied']}>
                  {data.map((a) => <tr key={a.id}><td><RowLink href={`/dashboard/applications/${a.id}`}>{a.job?.title}</RowLink></td><td><StageMark status={a.status} reached={a.stageReached} /></td><td className="tabular text-right">{a.matchScore === null ? <span className="text-slate">Not scored</span> : `${Math.round(a.matchScore)}%`}</td><td className="whitespace-nowrap">{formatDay(a.createdAt)}</td></tr>)}
                </Table>
              )}
            </Load>
          </Section>
          <Section title="Resume" action={can.write && <Button size="sm" look="quiet" onClick={() => setDialog('resume')}>Add</Button>}><ResumeView resumes={c.resumes} name={name} /></Section>
        </div>
        <Section title="Details" action={can.write && <Button size="sm" look="quiet" onClick={() => setDialog('edit')}>Edit</Button>}>
          <Facts className="sm:grid-cols-1" items={[
            ['Email', <a key="e" className="hover:underline" href={`mailto:${c.email}`}>{c.email}</a>], ['Phone', c.phone], ['LinkedIn', web(c.linkedin)], ['GitHub', web(c.github)], ['Portfolio', web(c.portfolio)],
            ['Skills', c.skills?.length ? <Tags values={c.skills} /> : null], ['Tags', c.tags?.length ? <Tags values={c.tags} /> : null],
          ]} />
        </Section>
      </div>
      <MessageDialog to={c.email} name={name} open={dialog === 'message'} onClose={close} />
      <Dialog open={dialog === 'job'} onClose={close} title={`Add ${name} to a job`}>
        {free.length ? <Form submit="Add to job" onSubmit={(v) => addToJob.mutateAsync(v.jobId)}><Select label="Job" name="jobId" choices={free.map((j) => ({ value: j.id, label: j.title }))} /></Form> : <p className="text-slate">There is no other open job. Publish one first.</p>}
      </Dialog>
      <Dialog open={dialog === 'resume'} onClose={close} title="Add a resume">
        <Form submit="Add resume" onSubmit={(_, form) => addResume.mutateAsync(new FormData(form).get('file') as File)}><Input label="File" name="file" type="file" accept=".pdf,.docx,.txt" className="py-2" hint="PDF, Word or text, up to 10 MB" /></Form>
      </Dialog>
      <Dialog open={dialog === 'edit'} onClose={close} title="Edit profile">
        <Form submit="Save profile" onSubmit={(v) => update.mutateAsync({ ...v, skills: splitList(v.skills) })}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="First name" name="firstName" defaultValue={c.firstName} /><Input label="Last name" name="lastName" optional defaultValue={c.lastName} />
            <Input label="Phone" name="phone" type="tel" optional defaultValue={c.phone || ''} /><Input label="Location" name="location" optional defaultValue={c.location || ''} />
          </div>
          <Input label="Skills" name="skills" optional hint="Separate with commas" defaultValue={c.skills?.join(', ')} />
          <Input label="LinkedIn" name="linkedin" type="url" optional defaultValue={c.linkedin || ''} /><Input label="GitHub" name="github" type="url" optional defaultValue={c.github || ''} /><Input label="Portfolio" name="portfolio" type="url" optional defaultValue={c.portfolio || ''} />
        </Form>
      </Dialog>
    </>
  );
}
