'use client';

import { useQuery } from '@tanstack/react-query';
import { Check, Clock, X } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { RequisitionForm } from '@/components/domain/requisition-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { Facts, Load, PageHeader, Prose, Section, Status, Tags } from '@/components/ui/display';
import { Form, Notice, Select, Textarea } from '@/components/ui/form';
import { Confirm, Dialog, Menu } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { Approval, Decision, RequisitionAction, RequisitionDetail } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { people } from '@/lib/forms';
import { formatDateTime, formatDay, formatMoney, words } from '@/lib/format';
import { APPROVER, REQUISITION, WORK_MODEL } from '@/lib/labels';
import { useAction } from '@/lib/query';
import { useMe } from '@/lib/session';

export default function RequisitionPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ['requisitions', id], queryFn: () => team.requisitions.get(id) });
  return <Load query={query} rows={6}>{(r) => <Detail requisition={r} />}</Load>;
}

const DONE: Record<RequisitionAction, string> = {
  submit: 'Submitted for approval', revise: 'Back in draft, ready to change', post: 'Job published', fill: 'Marked as filled', hold: 'Put on hold', resume: 'Hiring continues', cancel: 'Requisition cancelled',
};

function Detail({ requisition: r }: { requisition: RequisitionDetail }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<'hold' | 'cancel'>();
  const [revising, setRevising] = useState(false);
  const act = useAction(({ action, body }: { action: RequisitionAction; body?: object }) => team.requisitions.act(r.id, action, body), { done: (_, { action }) => DONE[action] });
  const update = useAction((body: object) => team.requisitions.update(r.id, body), { done: 'Requisition saved', quiet: true });
  const remove = useAction(() => team.requisitions.remove(r.id), { done: 'Draft deleted', then: () => router.replace('/dashboard/requisitions') });
  const audit = useQuery({ queryKey: ['requisitions', r.id, 'audit'], queryFn: () => team.requisitions.audit(r.id) });
  const allows = (action: RequisitionAction) => r.actions.includes(action);
  const drafting = r.status === 'DRAFT' || r.status === 'REJECTED';
  const status = REQUISITION[r.status];

  if (editing) {
    return (
      <>
        <PageHeader title={`Edit ${r.jobTitle}`} note={r.requisitionNumber}><Button look="secondary" onClick={() => setEditing(false)}>Discard changes</Button></PageHeader>
        <RequisitionForm requisition={r} submit="Save changes" onSave={async (body) => { await update.mutateAsync(body); setEditing(false); }} />
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={{ href: '/dashboard/requisitions', label: 'Requisitions' }}
        title={r.jobTitle}
        note={<><Status tone={status.tone}>{status.label}</Status><span>{r.requisitionNumber}</span><span>{r.headcountFilled} of {r.headcount} hired</span></>}
      >
        {r.job && <ButtonLink look="secondary" href={`/dashboard/jobs/${r.job.id}`}>Open the job</ButtonLink>}
        {r.canManage && drafting && <Button look="secondary" onClick={() => setEditing(true)}>Edit</Button>}
        {allows('submit') && <Button busy={act.isPending} onClick={() => act.mutate({ action: 'submit' })}>Submit for approval</Button>}
        {allows('post') && <Button busy={act.isPending} onClick={() => act.mutate({ action: 'post' })}>Publish the job</Button>}
        {allows('resume') && <Button busy={act.isPending} onClick={() => act.mutate({ action: 'resume' })}>Continue hiring</Button>}
        <Menu trigger={<Button look="secondary">More</Button>} items={[
          { label: 'Take back for changes', hidden: !allows('revise'), onSelect: () => setRevising(true) },
          { label: 'One more person hired', hidden: !allows('fill'), onSelect: () => act.mutate({ action: 'fill', body: { count: 1 } }) },
          { label: 'Put on hold', hidden: !allows('hold'), onSelect: () => setAsking('hold') },
          { label: 'Delete draft', danger: true, hidden: !r.canManage || r.status !== 'DRAFT' || !!r.submittedAt, onSelect: () => remove.mutate() },
          { label: 'Cancel requisition', danger: true, hidden: !allows('cancel'), onSelect: () => setAsking('cancel') },
        ]} />
      </PageHeader>
      <Confirm open={revising} onClose={() => setRevising(false)} title="Take this back for changes?" body="The approvals so far no longer count, and the reserved budget is released until you submit again." confirm="Take back" onConfirm={() => act.mutateAsync({ action: 'revise' })} />
      <Dialog open={!!asking} onClose={() => setAsking(undefined)} title={asking === 'hold' ? 'Put on hold' : 'Cancel this requisition'}>
        <Form submit={asking === 'hold' ? 'Put on hold' : 'Cancel requisition'} look={asking === 'cancel' ? 'danger' : 'primary'} onSubmit={async (v) => { await act.mutateAsync({ action: asking!, body: { reason: v.reason } }); setAsking(undefined); }}>
          <p className="text-slate">{asking === 'hold' ? 'The job leaves your careers page until you continue.' : 'The job is closed and the reserved budget is released. This cannot be undone.'}</p>
          <Textarea label="Reason" name="reason" rows={3} maxLength={2000} autoFocus />
        </Form>
      </Dialog>

      {r.rejectionReason && drafting && <Notice tone="bad" className="mb-7">Rejected: {r.rejectionReason}</Notice>}
      {r.canDecide && <Decide id={r.id} />}

      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="grid content-start gap-10">
          {r.justification && <Section title="Why it is needed"><Prose>{r.justification}</Prose></Section>}
          <Section title="Details">
            <Facts items={[
              ['Department', r.department?.name], ['Location', r.location?.name], ['Salary', `${formatMoney(r.salaryMin, r.currency)} to ${formatMoney(r.salaryMax, r.currency)}`], ['Job grade', r.jobGrade && `${r.jobGrade.name} (${r.jobGrade.code})`],
              ['Cost center', r.costCenter?.name], ['Reserved budget', r.budgetReserved ? formatMoney(r.budgetReserved, r.currency) : null], ['Hiring manager', r.hiringManagerName], ['Recruiter', r.recruiterName],
              ['Start date', formatDay(r.targetStartDate)], ['Kind', words(r.requisitionType)], ['Employment', `${words(r.employmentType)}, ${(WORK_MODEL[r.workModel.toLowerCase()] || r.workModel).toLowerCase()}`], ['Priority', words(r.priority)],
              ['Replaces', r.replacementEmployeeName], ['Internal notes', r.internalNotes], ['Skills', r.skills?.length ? <Tags values={r.skills} /> : null],
            ]} />
          </Section>
          {r.jobDescription && <Section title="Job description"><Prose>{r.jobDescription}</Prose></Section>}
        </div>
        <div className="grid content-start gap-10">
          {r.status === 'DRAFT' || (r.status === 'REJECTED' && !r.approvals.length) ? <Preview id={r.id} /> : r.approvals.length > 0 && (
            <Section title="Approval"><Chain steps={r.approvals} /></Section>
          )}
          {r.approvalHistory.length > 0 && <details><summary className="font-semibold text-forest">Earlier rounds</summary><div className="mt-4"><Chain steps={r.approvalHistory} /></div></details>}
          <Section title="History">
            <Load query={audit} rows={3}>
              {(entries) => <ul className="grid gap-3">{entries.map((e) => <li key={e.id}><span>{e.actionDescription}</span><time className="block text-xs text-slate">{formatDateTime(e.createdAt)}</time></li>)}</ul>}
            </Load>
          </Section>
        </div>
      </div>
    </>
  );
}

function Chain({ steps }: { steps: Approval[] }) {
  return (
    <ol className="grid">
      {[...steps].sort((a, b) => a.round - b.round || a.approvalLevel - b.approvalLevel).map((s, i, all) => {
        const refused = s.decision === 'REJECT' || s.decision === 'SEND_BACK';
        const waiting = !s.decision && !!s.dueDate && s.status === 'PENDING';
        return (
          <li key={s.id} className="relative flex gap-3 pb-6 last:pb-0">
            {i < all.length - 1 && <span className="absolute top-6 bottom-0 left-[11px] w-0.5 bg-line" aria-hidden />}
            <span className={cn('relative grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5', refused ? 'bg-red text-white' : s.decision === 'APPROVE' ? 'bg-forest text-white' : 'bg-mist text-slate')}>
              {refused ? <X aria-hidden /> : s.decision === 'APPROVE' ? <Check aria-hidden /> : <Clock aria-hidden />}
            </span>
            <span>
              <span className="block font-semibold">{s.approverName}</span>
              <span className="block text-slate">{APPROVER[s.approverRole]}{s.ruleCondition && ` (${s.ruleCondition})`}</span>
              <span className="block text-slate">
                {s.decision ? `${{ APPROVE: 'Approved', REJECT: 'Rejected', SEND_BACK: 'Sent back', DELEGATE: 'Delegated' }[s.decision]} ${s.respondedAt ? formatDay(s.respondedAt) : ''}` : waiting ? `Deciding, due ${formatDay(s.dueDate!)}` : words(s.status)}
                {waiting && s.slaStatus === 'OVERDUE' && <> <Status tone="bad">Overdue</Status></>}
              </span>
              {s.comments && <span className="mt-1 block">{s.comments}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Preview({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['requisitions', id, 'preview'], queryFn: () => team.requisitions.preview(id) });
  return (
    <Section title="Who will approve">
      <Load query={query} rows={2} empty={(d) => !d.length && <p className="text-slate">Nobody. No approval rule applies, so this is approved on submitting.</p>}>
        {(steps) => <ol className="grid gap-4">{steps.map((s, i) => <li key={i} className="flex gap-3"><span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-mist text-xs font-bold text-slate">{s.approvalLevel}</span><span><span className="block font-semibold">{s.approverName}</span><span className="block text-slate">{APPROVER[s.approverRole]}{s.ruleCondition && ` (${s.ruleCondition})`}</span></span></li>)}</ol>}
      </Load>
    </Section>
  );
}

function Decide({ id }: { id: string }) {
  const me = useMe().data;
  const users = useQuery({ queryKey: ['users'], queryFn: team.users.list });
  const [comments, setComments] = useState('');
  const [delegating, setDelegating] = useState(false);
  const decide = useAction((body: { decision: Decision; comments?: string; delegateTo?: string }) => team.requisitions.decide(id, body), {
    done: (_, { decision }) => ({ APPROVE: 'Approved', REJECT: 'Rejected', SEND_BACK: 'Sent back to the requester', DELEGATE: 'Delegated' })[decision],
  });
  const send = (decision: Decision) => decide.mutate({ decision, comments: comments || undefined });
  return (
    <section className="mb-10 max-w-3xl rounded-lg bg-tint p-6">
      <h2 className="mb-4 text-lg">This waits for your decision</h2>
      <Textarea label="Comment" optional hint="Needed when you send back or reject." rows={3} maxLength={2000} value={comments} onChange={(e) => setComments(e.target.value)} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Button busy={decide.isPending} onClick={() => send('APPROVE')}>Approve</Button>
        <Button look="secondary" disabled={decide.isPending || !comments.trim()} onClick={() => send('SEND_BACK')}>Send back for changes</Button>
        <Button look="secondary" className="text-red" disabled={decide.isPending || !comments.trim()} onClick={() => send('REJECT')}>Reject</Button>
        <Button look="quiet" onClick={() => setDelegating(true)}>Delegate</Button>
      </div>
      <Dialog open={delegating} onClose={() => setDelegating(false)} title="Delegate this decision">
        <Form submit="Delegate" onSubmit={async (v) => { await decide.mutateAsync({ decision: 'DELEGATE', delegateTo: v.delegateTo, comments: v.comments || undefined }); setDelegating(false); }}>
          <Select label="Colleague" name="delegateTo" choices={people(users.data?.filter((u) => u.id !== me?.id))} />
          <Textarea label="Note" name="comments" optional rows={2} />
        </Form>
      </Dialog>
    </section>
  );
}
