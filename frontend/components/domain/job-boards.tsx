'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyLine } from '@/components/ui/copy';
import { Load, Section, Status } from '@/components/ui/display';
import { Checkbox, Form, Input, Notice, Select } from '@/components/ui/form';
import { Confirm, Dialog } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { Job, JobOnBoard, WaitingApplication } from '@/lib/api/types';
import { formatAgo, plural } from '@/lib/format';
import { useAction } from '@/lib/query';
import { useCan } from '@/lib/session';
import { PRODUCT } from '@/lib/company';

/** Asks where a job should go. Without connected boards there is nothing to ask. */
export function PublishButton({ job }: { job: Job }) {
  const boards = useQuery({ queryKey: ['job-boards'], queryFn: team.boards.list });
  const [open, setOpen] = useState(false);
  const publish = useAction((channels?: string[]) => team.jobs.publish(job.id, channels), {
    done: 'Published on your careers page',
    then: () => setOpen(false),
  });
  const automatic = (boards.data?.boards || []).filter((b) => b.on && b.via !== 'hand');
  const label = job.status === 'draft' ? 'Publish' : 'Publish again';
  // A job that is published again starts from where it was before.
  const before = job.status === 'closed' ? job.channels || [] : null;
  return (
    <>
      <Button busy={publish.isPending || boards.isPending} onClick={() => (automatic.length ? setOpen(true) : publish.mutate(undefined))}>{label}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Publish ${job.title}`}>
        <Form submit="Publish" onSubmit={(v) => publish.mutateAsync(v.channels ? v.channels.split(',') : [])}>
          <p className="text-slate">It appears on your careers page and on the job boards you choose here. All applications come back to this job.</p>
          <fieldset className="grid gap-2.5">
            <legend className="mb-2 font-semibold">Job boards</legend>
            {automatic.map((b) => <Checkbox key={b.id} name="channels" value={b.id} label={b.name} defaultChecked={before?.length ? before.includes(b.id) : b.auto} />)}
          </fieldset>
        </Form>
      </Dialog>
    </>
  );
}

const onThisComputer = () => /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);

function state(b: JobOnBoard) {
  if (b.status === 'live') return { tone: 'active' as const, label: 'Posted', note: b.updatedAt && `Sent ${formatAgo(b.updatedAt)}` };
  if (b.status === 'listed') {
    if (b.via === 'page' && onThisComputer()) return { tone: 'warning' as const, label: 'Waiting', note: `Google can find it only once ${PRODUCT} is on the internet.` };
    if (b.via === 'page') return { tone: 'active' as const, label: 'Ready for Google', note: 'Google finds it on your careers page, usually within some days.' };
    return { tone: 'warning' as const, label: 'In the feed', note: b.openedAt ? `The feed was last opened ${formatAgo(b.openedAt)}.` : `${b.name} has not opened the feed yet.` };
  }
  if (b.status === 'failed') return { tone: 'bad' as const, label: b.stillThere ? 'Still there' : 'Not posted', note: `${b.error}${b.retryAt ? `. We try again ${formatAgo(b.retryAt)}.` : ''}` };
  if (b.status === 'working') return { tone: 'warning' as const, label: 'Sending', note: '' };
  if (b.status === 'removed') return { tone: 'neutral' as const, label: 'Taken down', note: '' };
  return { tone: 'neutral' as const, label: 'Not here', note: '' };
}

/** Where one job is posted, and the switch for each place. */
export function JobPostings({ job, path }: { job: Job; path: string }) {
  const can = useCan();
  const query = useQuery({
    queryKey: ['job-boards', job.id],
    queryFn: () => team.boards.forJob(job.id),
    refetchInterval: (q) => (q.state.data?.some((b) => b.status === 'working' || (b.chosen && !b.status && b.via !== 'hand')) ? 2000 : false),
  });
  const choose = useAction((channels: string[]) => team.boards.choose(job.id, channels), { done: 'Job boards updated' });
  const retry = useAction(() => team.boards.retry(job.id));
  return (
    <Section title="Job boards" note="Changes to the job follow by themselves, and closing it takes it down everywhere." action={can.admin && <ButtonLink size="sm" look="secondary" href="/dashboard/settings?tab=boards">Set up boards</ButtonLink>}>
      <Load query={query} rows={2} empty={(d) => !d.length && <p className="text-slate">No job board is connected yet, so this job is on your careers page only.</p>}>
        {(all) => {
          const chosen = all.filter((b) => b.chosen).map((b) => b.board);
          return (
            <ul className="divide-y divide-line border-y border-line">
              {all.map((b) => b.via === 'hand' ? (
                <li key={b.board}><CopyLine label={b.name} note={`Post it at ${b.name} by hand with this link, or let applications go to your connected mailbox.`} value={`${location.origin}${path}?source=${b.board}`} /></li>
              ) : (
                <li key={b.board} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex items-center gap-2.5 font-semibold">{b.name}<Status tone={state(b).tone}>{state(b).label}</Status></p>
                    {state(b).note && <p className="mt-0.5 text-slate">{state(b).note}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    {b.url && b.status === 'live' && b.via === 'api' && <ButtonLink size="sm" look="quiet" href={b.url} external>Open</ButtonLink>}
                    {can.write && b.status === 'failed' && <Button size="sm" look="secondary" busy={retry.isPending} onClick={() => retry.mutate()}>Try again</Button>}
                    {can.write && (
                      <Button size="sm" look={b.chosen ? 'quiet' : 'secondary'} busy={choose.isPending} aria-label={b.chosen ? `Take down from ${b.name}` : `Post on ${b.name}`} onClick={() => choose.mutate(b.chosen ? chosen.filter((x) => x !== b.board) : [...chosen, b.board])}>
                        {b.chosen ? 'Take down' : 'Post here'}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          );
        }}
      </Load>
    </Section>
  );
}

/** Applications from job boards that could not be matched without a person. */
export function WaitingApplications() {
  const can = useCan();
  const query = useQuery({ queryKey: ['job-boards', 'inbound'], queryFn: team.boards.waiting, enabled: can.write, refetchInterval: 60_000 });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list, enabled: !!query.data?.length });
  const [item, setItem] = useState<WaitingApplication>();
  const [open, setOpen] = useState(false);
  const assign = useAction((body: { jobId: string; firstName: string; lastName: string; email: string }) => team.boards.assign(item!.id, body), { done: 'Application added', quiet: true, then: () => setItem(undefined) });
  const dismiss = useAction(team.boards.dismiss, { done: 'Removed' });
  const file = useAction((w: WaitingApplication) => team.file(w.fileUrl!, 'resume'));
  const all = query.data || [];
  if (!all.length) return null;
  return (
    <>
      <Notice tone="warning" className="mb-5">
        <span className="flex flex-wrap items-center justify-between gap-3">
          {plural(all.length, 'application')} from job boards {all.length === 1 ? 'needs' : 'need'} a look before {all.length === 1 ? 'it' : 'they'} can be added.
          <Button size="sm" look="secondary" onClick={() => setOpen(true)}>Look through them</Button>
        </span>
      </Notice>
      <Dialog open={open && !item} onClose={() => !item && setOpen(false)} title="Applications to look at" wide>
        <ul className="divide-y divide-line border-y border-line">
          {all.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
              <div className="min-w-0 flex-1 basis-72">
                <p className="font-semibold">{[w.person?.firstName, w.person?.lastName].filter(Boolean).join(' ') || w.person?.email || 'Unknown person'}</p>
                <p className="text-slate">{w.reason}. {w.boardName ? `From ${w.boardName}` : 'By email'}, {formatAgo(w.createdAt)}.</p>
                {w.subject && <p className="truncate text-slate">{w.subject}</p>}
              </div>
              <div className="flex gap-2">
                {w.fileUrl && <Button size="sm" look="quiet" onClick={() => file.mutate(w)}>Resume</Button>}
                <Confirm title="Remove this application?" body="The resume and details are deleted. Use this for messages that are not applications." confirm="Remove" onConfirm={() => dismiss.mutateAsync(w.id)} trigger={(ask) => <Button size="sm" look="quiet" className="text-red hover:bg-red-tint" onClick={ask}>Remove</Button>} />
                <Button size="sm" onClick={() => setItem(w)}>Add to a job</Button>
              </div>
            </li>
          ))}
        </ul>
      </Dialog>
      <Dialog open={!!item} onClose={() => setItem(undefined)} title="Add to a job">
        <Form submit="Add application" onSubmit={(v) => assign.mutateAsync({ jobId: v.jobId, firstName: v.firstName, lastName: v.lastName || '', email: v.email })}>
          <Select label="Job" name="jobId" placeholder="Choose" defaultValue={item?.jobId || ''} choices={(jobs.data || []).filter((j) => j.status === 'posted').map((j) => ({ value: j.id, label: j.title }))} />
          <div className="grid gap-5 sm:grid-cols-2"><Input label="First name" name="firstName" defaultValue={item?.person?.firstName} /><Input label="Last name" name="lastName" optional defaultValue={item?.person?.lastName} /></div>
          <Input label="Email" name="email" type="email" defaultValue={item?.person?.email} hint="They get the usual confirmation." />
        </Form>
      </Dialog>
    </>
  );
}
