'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { CampaignForm } from '@/components/domain/campaign-form';
import { Button } from '@/components/ui/button';
import { Empty, Load, PageHeader, Prose, Section, Status, Table } from '@/components/ui/display';
import { Form, Input, Notice } from '@/components/ui/form';
import { Confirm, Dialog, Menu } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { Campaign } from '@/lib/api/types';
import { formatDateTime, fullName, inMinutes, plural, toLocalInput } from '@/lib/format';
import { CAMPAIGN } from '@/lib/labels';
import { useAction } from '@/lib/query';
import { useCan } from '@/lib/session';

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({ queryKey: ['campaigns', id], queryFn: () => team.campaigns.get(id), refetchInterval: (q) => (q.state.data?.status === 'sending' ? 2000 : false) });
  return <Load query={query}>{(c) => <Detail campaign={c} />}</Load>;
}

function Detail({ campaign: c }: { campaign: Campaign }) {
  const can = useCan();
  const router = useRouter();
  const [scheduling, setScheduling] = useState(false);
  const act = useAction((action: 'send' | 'pause' | 'resume' | 'cancel') => team.campaigns.act(c.id, action), { done: (_, a) => ({ send: 'Sending has started', pause: 'Paused', resume: 'Sending continues', cancel: 'Cancelled' })[a] });
  const save = useAction((body: object) => team.campaigns.update(c.id, body as Campaign), { done: 'Campaign saved', quiet: true });
  const schedule = useAction((at: string) => team.campaigns.schedule(c.id, at), { done: 'Scheduled', quiet: true, then: () => setScheduling(false) });
  const remove = useAction(() => team.campaigns.remove(c.id), { done: 'Campaign deleted', then: () => router.replace('/dashboard/campaigns') });
  const audience = useQuery({ queryKey: ['audience', c.recipientCriteria], queryFn: () => team.campaigns.audience(c.recipientCriteria || {}), enabled: c.status === 'draft' });
  const recipients = useQuery({ queryKey: ['campaigns', c.id, 'recipients', c.status, c.sentCount], queryFn: () => team.campaigns.recipients(c.id), enabled: c.status !== 'draft' && c.status !== 'scheduled', placeholderData: (old) => old, refetchInterval: c.status === 'sending' ? 5000 : false });
  const connections = useQuery({ queryKey: ['connections'], queryFn: team.connections.status });
  const email = connections.data?.find((x) => x.provider === 'email');
  const status = CAMPAIGN[c.status];

  return (
    <>
      <PageHeader back={{ href: '/dashboard/campaigns', label: 'Campaigns' }} title={c.name} note={<><Status tone={status.tone}>{status.label}</Status>{c.status === 'scheduled' && c.scheduledAt && <span>Goes out {formatDateTime(c.scheduledAt)}</span>}{c.totalRecipients > 0 && c.status !== 'draft' && <span>{c.sentCount} of {c.totalRecipients} sent{c.failedCount > 0 && `, ${c.failedCount} failed`}</span>}</>}>
        {can.write && (
          <>
            {c.status === 'draft' && <Button look="secondary" onClick={() => setScheduling(true)}>Schedule</Button>}
            {c.status === 'draft' && <Confirm title="Send this now?" body={`It goes to ${plural(audience.data?.total ?? 0, 'person', 'people')} and cannot be taken back.`} confirm="Send now" onConfirm={() => act.mutateAsync('send')} trigger={(open) => <Button disabled={!audience.data?.total} onClick={open}>Send now</Button>} />}
            {(c.status === 'sending' || c.status === 'scheduled') && <Button look="secondary" busy={act.isPending} onClick={() => act.mutate('pause')}>Pause</Button>}
            {c.status === 'paused' && <Button busy={act.isPending} onClick={() => act.mutate('resume')}>Continue</Button>}
            <Menu trigger={<Button look="secondary">More</Button>} items={[
              { label: 'Cancel the rest', hidden: !['scheduled', 'sending', 'paused'].includes(c.status), onSelect: () => act.mutate('cancel') },
              { label: 'Delete', danger: true, hidden: c.status === 'sending', onSelect: () => remove.mutate() },
            ]} />
          </>
        )}
      </PageHeader>
      {email && !email.connected && <Notice tone="warning" className="mb-7">Email is not set up on this server, so nothing can be sent yet. Whoever runs the server adds the provider.</Notice>}
      {c.status === 'draft' && can.write ? <CampaignForm campaign={c} submit="Save draft" onSave={save.mutateAsync} /> : (
        <div className="grid gap-10">
          <Section title={c.subject}><div className="rounded-lg bg-mist p-6"><Prose>{c.textContent}</Prose></div></Section>
          {recipients.isEnabled && (
            <Section title="Recipients">
              <Load query={recipients} empty={(d) => !d.length && <Empty title="Nobody was on the list" />}>
                {(list) => <Table head={['Name', 'Email', 'Result']}>{list.slice(0, 200).map((r) => <tr key={r.id}><td>{fullName(r)}</td><td>{r.email}</td><td>{r.status === 'failed' ? <span className="text-red">Failed{r.error && `: ${r.error}`}</span> : { pending: r.error ? `Will be tried again: ${r.error}` : 'Waiting', sending: 'Sending', sent: 'Sent' }[r.status]}</td></tr>)}</Table>}
              </Load>
            </Section>
          )}
        </div>
      )}
      <Dialog open={scheduling} onClose={() => setScheduling(false)} title="Schedule">
        <Form submit="Schedule" onSubmit={(v) => schedule.mutateAsync(new Date(v.at).toISOString())}>
          <Input label="Send at" name="at" type="datetime-local" min={toLocalInput(new Date())} defaultValue={toLocalInput(inMinutes(24 * 60))} hint="Your own time zone. Who gets it is decided at that moment." />
        </Form>
      </Dialog>
    </>
  );
}
