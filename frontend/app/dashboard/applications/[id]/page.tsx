'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { StageMark } from '@/components/brand/ribbon';
import { InterviewItem, ScheduleDialog } from '@/components/domain/interview';
import { MessageDialog } from '@/components/domain/message-dialog';
import { ResumeView } from '@/components/domain/resume';
import { Button } from '@/components/ui/button';
import { Facts, Load, PageHeader, Prose, Section, Status } from '@/components/ui/display';
import { Form, Input, Notice, Textarea } from '@/components/ui/form';
import { Confirm, Dialog, Menu } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { ApplicationDetail, ApplicationStatus, Stage } from '@/lib/api/types';
import { formatDay, formatSalary, fullName, inDays, words } from '@/lib/format';
import { APPLICATION_LABEL, sourceLabel, STAGES } from '@/lib/labels';
import { useAction } from '@/lib/query';
import { useCan } from '@/lib/session';

export default function ApplicationPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ['applications', id], queryFn: () => team.applications.get(id) });
  return <Load query={query} rows={6}>{(a) => <Detail application={a} />}</Load>;
}

const NEXT_STEP: Partial<Record<ApplicationStatus, string>> = {
  applied: 'Start screening',
  screening: 'Shortlist',
};

function Detail({ application: a }: { application: ApplicationDetail }) {
  const can = useCan();
  const [dialog, setDialog] = useState<'interview' | 'offer' | 'message'>();
  const close = () => setDialog(undefined);
  const name = fullName(a.candidate);
  const move = useAction((status: ApplicationStatus) => team.applications.move(a.id, status), { done: (_, s) => `${name} moved to ${APPLICATION_LABEL[s]}` });
  const analyze = useAction(() => team.candidates.analyze(a.candidateId, a.jobId), { done: 'Match updated' });
  const note = useAction((text: string) => team.applications.note(a.id, text), { done: 'Notes saved', quiet: true });
  const offer = useAction((body: object) => team.applications.offer(a.id, body), { done: 'Offer sent', quiet: true });

  const ended = a.status === 'rejected' || a.status === 'withdrawn';
  const active = !ended && a.status !== 'hired';
  const next = STAGES[STAGES.indexOf(a.status as Stage) + 1];
  const answers = Object.entries(a.answers || {}).filter(([key, v]) => v !== '' && v !== null && !['firstName', 'lastName', 'email', 'phone'].includes(key));

  return (
    <>
      <PageHeader
        back={{ href: `/dashboard/jobs/${a.jobId}`, label: a.job.title }}
        title={name}
        note={<><StageMark status={a.status} reached={a.stageReached} /><span>Applied {formatDay(a.createdAt)}</span><Link href={`/dashboard/candidates/${a.candidateId}`} className="font-semibold text-forest hover:underline">Full profile</Link></>}
      >
        {can.write && (
          <>
            {active && NEXT_STEP[a.status] && <Button busy={move.isPending} onClick={() => move.mutate(next)}>{NEXT_STEP[a.status]}</Button>}
            {active && (a.status === 'shortlisted' || a.status === 'interview') && <Button look={a.status === 'interview' && a.interviews.length ? 'secondary' : 'primary'} onClick={() => setDialog('interview')}>Schedule interview</Button>}
            {active && a.status === 'interview' && a.interviews.length > 0 && <Button onClick={() => setDialog('offer')}>Make an offer</Button>}
            {a.status === 'offer' && <Button busy={move.isPending} onClick={() => move.mutate('hired')}>Mark as hired</Button>}
            <Button look="secondary" onClick={() => setDialog('message')}>Message</Button>
            <Menu
              trigger={<Button look="secondary">Move to</Button>}
              items={(Object.keys(APPLICATION_LABEL) as ApplicationStatus[])
                .filter((s) => s !== a.status && s !== 'withdrawn' && s !== 'rejected')
                .map((s) => ({ label: APPLICATION_LABEL[s], onSelect: () => (s === 'offer' && !a.offer ? setDialog('offer') : move.mutate(s)) }))}
            />
            {active && (
              <Confirm
                title={`Reject ${name}?`}
                body="They will be told that they were not selected. You can move them back later, but the email cannot be taken back."
                confirm="Reject and notify"
                onConfirm={() => move.mutateAsync('rejected')}
                trigger={(open) => <Button look="quiet" className="text-red hover:bg-red-tint" onClick={open}>Reject</Button>}
              />
            )}
          </>
        )}
      </PageHeader>

      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="grid content-start gap-10">
          {a.offer && (
            <Section title="Offer" action={a.offer.response ? <Status tone={a.offer.response === 'accepted' ? 'good' : 'bad'}>{words(a.offer.response)}</Status> : <Status tone="warning">Waiting for an answer</Status>}>
              <Facts items={[['Compensation', a.offer.compensation], ['Start date', formatDay(a.offer.startDate)], ['Answer by', formatDay(a.offer.responseDeadline)], ['Sent', formatDay(a.offer.sentAt)], ['Benefits', a.offer.benefits]]} />
            </Section>
          )}
          <Section title="Interviews" action={can.write && active && <Button size="sm" look="quiet" onClick={() => setDialog('interview')}>Schedule</Button>}>
            {a.interviews.length ? <div className="divide-y divide-line border-y border-line">{a.interviews.map((i) => <InterviewItem key={i.id} interview={i} />)}</div> : <p className="text-slate">None yet.</p>}
          </Section>
          {a.coverLetter && <Section title="Cover letter"><Prose>{a.coverLetter}</Prose></Section>}
          {answers.length > 0 && <Section title="Answers"><Facts items={answers.map(([k, v]) => [/[A-Z]/.test(k) || k.includes('_') ? words(k.replace(/([A-Z])/g, ' $1')) : words(k), Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)])} /></Section>}
          <Section title="Resume"><ResumeView resumes={a.candidate.resumes} name={name} /></Section>
        </div>

        <div className="grid content-start gap-10">
          <Section title="Match with the job" action={can.write && !!a.candidate.resumes?.length && <Button size="sm" look="quiet" busy={analyze.isPending} onClick={() => analyze.mutate()}>{a.matchScore === null ? 'Score' : 'Score again'}</Button>}>
            {a.matchScore === null ? <p className="text-slate">Not scored. Scoring compares the resume with the job.</p> : (
              <>
                <p className="font-display text-2xl font-extrabold">{Math.round(a.matchScore)}%</p>
                <span className="mt-2 block h-1.5 rounded-full bg-mist" aria-hidden><span className="block h-full rounded-full bg-green" style={{ width: `${a.matchScore}%` }} /></span>
                <List title="Speaks for them" items={a.aiAnalysis?.strengths} />
                <List title="Missing or unclear" items={a.aiAnalysis?.gaps} />
                {a.aiAnalysis?.recommendation && <p className="mt-4">{a.aiAnalysis.recommendation}</p>}
              </>
            )}
          </Section>
          <Section title="Contact">
            <Facts className="sm:grid-cols-1" items={[['Email', <a key="e" className="hover:underline" href={`mailto:${a.candidate.email}`}>{a.candidate.email}</a>], ['Phone', a.candidate.phone], ['Location', a.candidate.location], ['Came from', sourceLabel(a.source)], ['Salary for this job', formatSalary(a.job)]]} />
          </Section>
          <Section title="Team notes" note="Candidates never see these.">
            <Form key={a.notes} submit={can.write ? 'Save notes' : undefined} onSubmit={(v) => note.mutateAsync(v.notes)}>
              <Textarea label="Notes" name="notes" optional rows={5} defaultValue={a.notes || ''} readOnly={!can.write} />
            </Form>
          </Section>
        </div>
      </div>

      <ScheduleDialog applicationId={a.id} open={dialog === 'interview'} onClose={close} />
      <MessageDialog to={a.candidate.email} name={name} jobTitle={a.job.title} open={dialog === 'message'} onClose={close} />
      <Dialog open={dialog === 'offer'} onClose={close} title={`Offer to ${name}`}>
        <Form
          submit="Send offer"
          onSubmit={async (v) => {
            await offer.mutateAsync({ ...v, benefits: v.benefits || undefined });
            close();
          }}
        >
          <Input label="Compensation" name="compensation" placeholder="$120,000 per year" defaultValue={formatSalary(a.job)?.includes(' to ') ? '' : formatSalary(a.job) || ''} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="Start date" name="startDate" type="date" min={inDays(1)} defaultValue={inDays(30)} />
            <Input label="Answer by" name="responseDeadline" type="date" min={inDays(1)} defaultValue={inDays(7)} />
          </div>
          <Textarea label="Benefits" name="benefits" optional rows={3} />
          <Notice>The candidate gets an email and accepts or declines in their portal.</Notice>
        </Form>
      </Dialog>
    </>
  );
}

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return <div className="mt-4"><h3 className="text-sm font-semibold">{title}</h3><ul className="mt-1 grid list-disc gap-0.5 pl-4 marker:text-green">{items.map((s, i) => <li key={i}>{s}</li>)}</ul></div>;
}
