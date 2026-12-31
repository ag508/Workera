'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Load, Section, Status } from '@/components/ui/display';
import { Form, Input } from '@/components/ui/form';
import { Confirm, Dialog } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { Connection } from '@/lib/api/types';
import { plural } from '@/lib/format';
import { useAction } from '@/lib/query';
import { PRODUCT } from '@/lib/company';

const ABOUT: Record<Connection['provider'], { on: string; off: string }> = {
  googleCalendar: { on: 'Interviews are added to the calendar with a Google Meet link.', off: 'Adds interviews to a calendar and creates Google Meet links.' },
  zoom: { on: 'Interviews can get their own Zoom link.', off: 'Creates a Zoom link for each interview.' },
  email: { on: 'Messages, invitations and campaigns are sent by email.', off: 'Without it, no email leaves this server. Set RESEND_API_KEY or the SMTP values on the server.' },
  ai: { on: 'Reads resumes, scores applicants and drafts job descriptions.', off: 'Resumes are read and scored by simple rules. Set NVIDIA_NIM_API_KEY on the server to use AI.' },
};

export function Connections() {
  const status = useQuery({ queryKey: ['connections'], queryFn: team.connections.status });
  const settings = useQuery({ queryKey: ['connections', 'settings'], queryFn: team.connections.settings });
  const [open, setOpen] = useState<'zoom' | 'googleCalendar'>();
  const save = useAction(team.connections.save, { done: 'Saved', quiet: true, then: () => setOpen(undefined) });
  const connect = useAction(team.connections.connectGoogle, { then: ({ url }) => window.location.assign(url) });
  const test = useAction(team.connections.testZoom, { done: 'Zoom works' });
  const disconnect = useAction(team.connections.disconnect, { done: 'Disconnected' });
  const s = settings.data || {};
  return (
    <Section title="Connections">
      <Load query={status}>
        {(list) => (
          <ul className="max-w-3xl divide-y divide-line border-y border-line">
            {list.map((c) => (
              <li key={c.provider} className="flex flex-wrap items-center justify-between gap-4 py-5">
                <div className="max-w-md">
                  <p className="flex items-center gap-2.5 font-semibold">{c.name}<Status tone={c.connected ? 'active' : 'neutral'}>{c.connected ? 'Connected' : 'Not connected'}</Status></p>
                  <p className="mt-1 text-slate">{c.connected ? ABOUT[c.provider].on : ABOUT[c.provider].off}{c.account && ` Signed in as ${c.account}.`}</p>
                  {!!c.waiting?.count && <p className="mt-2 text-red">{plural(c.waiting.count, 'email')} could not be sent yet. {PRODUCT} keeps trying for three days.{c.waiting.error && ` The email service says: ${c.waiting.error}`}</p>}
                </div>
                {c.managedBy === 'company' && (
                  <div className="flex gap-2">
                    {c.provider === 'googleCalendar' && !c.connected && c.ready && <Button size="sm" busy={connect.isPending} onClick={() => connect.mutate()}>Sign in with Google</Button>}
                    {c.provider === 'zoom' && c.connected && <Button size="sm" look="secondary" busy={test.isPending} onClick={() => test.mutate()}>Test</Button>}
                    <Button size="sm" look="secondary" onClick={() => setOpen(c.provider as 'zoom')}>{c.connected || c.ready ? 'Change keys' : 'Set up'}</Button>
                    {c.connected && <Confirm title={`Disconnect ${c.name}?`} body="Interviews that are already planned keep their links." confirm="Disconnect" onConfirm={() => disconnect.mutateAsync(c.provider as 'zoom')} trigger={(ask) => <Button size="sm" look="quiet" className="text-red hover:bg-red-tint" onClick={ask}>Disconnect</Button>} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Load>
      <Dialog open={open === 'zoom'} onClose={() => setOpen(undefined)} title="Set up Zoom">
        <Form submit="Save" onSubmit={(v) => save.mutateAsync({ zoom: { accountId: v.accountId, clientId: v.clientId, clientSecret: v.clientSecret || undefined } })}>
          <p className="text-slate">In the Zoom App Marketplace, create a Server-to-Server OAuth app that may create meetings, and copy its values here.</p>
          <Input label="Account ID" name="accountId" defaultValue={s.zoom?.accountId} /><Input label="Client ID" name="clientId" defaultValue={s.zoom?.clientId} />
          <Input label="Client secret" name="clientSecret" type="password" autoComplete="off" optional={!!s.zoom?.clientSecret} hint={s.zoom?.clientSecret && 'Leave empty to keep the saved one.'} />
        </Form>
      </Dialog>
      <Dialog open={open === 'googleCalendar'} onClose={() => setOpen(undefined)} title="Set up Google Calendar">
        <Form submit="Save" onSubmit={(v) => save.mutateAsync({ googleCalendar: { clientId: v.clientId, clientSecret: v.clientSecret || undefined } })}>
          <p className="text-slate">In Google Cloud, create an OAuth client for a web application with the Calendar API, and allow this redirect address: <span className="font-semibold break-all text-ink">{typeof location !== 'undefined' && `${location.origin}/oauth/google`}</span></p>
          <Input label="Client ID" name="clientId" defaultValue={s.googleCalendar?.clientId} />
          <Input label="Client secret" name="clientSecret" type="password" autoComplete="off" optional={!!s.googleCalendar?.clientSecret} hint={s.googleCalendar?.clientSecret && 'Leave empty to keep the saved one.'} />
        </Form>
      </Dialog>
    </Section>
  );
}
