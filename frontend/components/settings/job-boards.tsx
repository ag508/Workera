'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyLine } from '@/components/ui/copy';
import { Load, Section, Status } from '@/components/ui/display';
import { Checkbox, Filter, Form, Input, Notice } from '@/components/ui/form';
import { Confirm, Dialog } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { JobBoard } from '@/lib/api/types';
import { formatAgo } from '@/lib/format';
import { useAction } from '@/lib/query';
import { PRODUCT } from '@/lib/company';

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRIES = 'AE AT AU BD BE BR CA CH CN CZ DE DK EG ES FI FR GB GH GR HK HU ID IE IL IN IT JP KE KR LK MX MY NG NL NO NP NZ PH PK PL PT RO SA SE SG TH TR UA US VN ZA'
  .split(' ').map((value) => ({ value, label: names.of(value) || value })).sort((a, b) => a.label.localeCompare(b.label));

const GROUPS: { title: string; note: string; has: (b: JobBoard) => boolean }[] = [
  { title: 'Posts right away', note: `${PRODUCT} posts, changes and closes the job there by itself.`, has: (b) => b.via === 'api' || b.via === 'page' },
  { title: 'Reads your jobs by itself', note: 'These boards fetch a list of your jobs a few times a day. Switch one on, register the address you get there once, and every job you choose appears and disappears by itself.', has: (b) => b.via === 'feed' && b.needs === 'registration' },
  { title: 'Needs their approval first', note: 'These boards decide themselves whom they accept. Switch one on to get the address they ask for, and apply with it. Jobs appear there only after they agree.', has: (b) => b.needs === 'approval' },
  { title: 'Posted by hand, applications collected', note: 'These boards let no other software post without their own contract. Post the job there and send its applications to the mailbox below.', has: (b) => b.via === 'hand' },
];

const ABOUT: Record<string, string> = {
  google: 'Shows your jobs in Google search. Needs a public website that you confirmed in Search Console.',
  telegram: 'Create a bot with BotFather and make it an administrator of your channel.',
  linkedin: 'Ask for "Basic Jobs" and name how many jobs you post and where. Applicants come to your own form.',
  indeed: 'Indeed asks for a launched, paid product with at least 10 customers.',
  ziprecruiter: 'Ask their integration team for access.',
};

export function JobBoards() {
  const query = useQuery({ queryKey: ['job-boards'], queryFn: team.boards.list });
  const country = useAction(team.boards.setCountry, { done: 'Country saved' });
  const set = useAction(({ id, ...body }: { id: string; on?: boolean; auto?: boolean }) => team.boards.set(id, body), { done: (_, { on }) => (on === undefined ? 'Saved' : on ? 'Switched on' : 'Switched off') });
  const [editing, setEditing] = useState<JobBoard>();
  const save = useAction((body: object) => team.boards.set(editing!.id, body), { done: 'Saved', quiet: true, then: () => setEditing(undefined) });
  return (
    <Load query={query} rows={6}>
      {(data) => (
        <div className="grid max-w-3xl gap-12">
          {!data.reachable && <Notice tone="warning">This {PRODUCT} runs on a private address. The mailbox works, but links to your jobs open only on this computer, and job boards can read your jobs only once {PRODUCT} is on the internet.</Notice>}
          {GROUPS.map((g) => (
            <Section key={g.title} title={g.title} note={g.note}>
              <ul className="divide-y divide-line border-y border-line">
                {data.boards.filter(g.has).map((b) => {
                  const needsKeys = b.via === 'api' && !b.hasToken;
                  return (
                    <li key={b.id} className="py-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 max-w-md">
                          <p className="flex items-center gap-2.5 font-semibold">{b.name}<Status tone={b.on ? 'active' : 'neutral'}>{b.on ? 'On' : 'Off'}</Status></p>
                          {ABOUT[b.id] && <p className="mt-1 text-slate">{ABOUT[b.id]}</p>}
                          {b.channel && <p className="mt-1 text-slate">Channel {b.channel}</p>}
                          {b.on && b.via === 'feed' && <p className="mt-1 text-slate">{b.openedAt ? `Feed last opened ${formatAgo(b.openedAt)}` : 'Nobody has opened the feed yet'}</p>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {b.contact && <ButtonLink size="sm" look="quiet" href={b.contact} external>{b.contact.startsWith('mailto:') ? 'Write to them' : b.id === 'telegram' ? 'Open BotFather' : b.id === 'google' ? 'Search Console' : `Open ${b.name}`}</ButtonLink>}
                          {(b.via === 'api' || b.id === 'linkedin') && (b.hasToken || b.id === 'linkedin' ? <Button size="sm" look="secondary" aria-label={`Change ${b.name}`} onClick={() => setEditing(b)}>Change</Button> : null)}
                          <Button size="sm" look={b.on ? 'quiet' : 'secondary'} aria-label={`${b.on ? 'Switch off' : 'Switch on'} ${b.name}`} busy={set.isPending && set.variables?.id === b.id} onClick={() => (needsKeys ? setEditing(b) : set.mutate({ id: b.id, on: !b.on }))}>{b.on ? 'Switch off' : needsKeys ? 'Set up' : 'Switch on'}</Button>
                        </div>
                      </div>
                      {b.on && b.feedUrl && <CopyLine label="Address of the job list" value={b.feedUrl} />}
                      {b.on && b.via !== 'hand' && <Checkbox className="mt-2" label="Choose it for every new job" checked={b.auto} onChange={(e) => set.mutate({ id: b.id, auto: e.target.checked })} />}
                    </li>
                  );
                })}
              </ul>
            </Section>
          ))}
          <Mailbox />
          <Section title="Country of your jobs" note="Boards need a country. It is used when a job's location names none, such as just &quot;Pune&quot;.">
            <Filter label="Country" value={data.country || ''} onChange={(v) => country.mutate(v)} choices={[{ value: '', label: 'Not set' }, ...COUNTRIES]} />
          </Section>
          <Dialog open={!!editing} onClose={() => setEditing(undefined)} title={`Set up ${editing?.name}`}>
            {editing?.id === 'telegram' ? (
              <Form submit="Check and save" onSubmit={(v) => save.mutateAsync({ on: true, token: v.token || undefined, channel: v.channel })}>
                <ol className="grid list-decimal gap-1 pl-5 text-slate">
                  <li>In Telegram, write /newbot to @BotFather and copy the token it gives you.</li>
                  <li>Create a public channel, and add the bot as an administrator who may post messages.</li>
                </ol>
                <Input label="Bot token" name="token" type="password" autoComplete="off" optional={editing.hasToken} hint={editing.hasToken ? 'Leave empty to keep the saved one.' : undefined} />
                <Input label="Channel" name="channel" placeholder="@yourcompanyjobs" defaultValue={editing.channel || ''} />
              </Form>
            ) : (
              <Form submit="Save" onSubmit={(v) => save.mutateAsync({ companyId: v.companyId || '' })}>
                <Input label="LinkedIn company number" name="companyId" inputMode="numeric" pattern="\d*" title="Digits only" optional defaultValue={editing?.companyId || ''} hint="The number in the address of your company page when you open it as its admin." />
              </Form>
            )}
          </Dialog>
        </div>
      )}
    </Load>
  );
}

const PROVIDERS = [['Gmail', 'imap.gmail.com'], ['Outlook', 'outlook.office365.com'], ['Zoho', 'imap.zoho.com']];

function Mailbox() {
  const query = useQuery({ queryKey: ['job-boards', 'mailbox'], queryFn: team.boards.mailbox });
  const [open, setOpen] = useState(false);
  const connect = useAction(team.boards.connectMailbox, { done: 'Mailbox connected', quiet: true, then: () => setOpen(false) });
  const check = useAction(team.boards.checkMailbox, { done: (m) => (m?.error ? undefined : 'Mailbox read') });
  const disconnect = useAction(team.boards.disconnectMailbox, { done: 'Mailbox disconnected' });
  return (
    <Section title="Applications and answers by email" note={`${PRODUCT} reads this mailbox every five minutes. Applications that job boards such as Naukri send there become applicants, and answers to your emails appear in the inbox. Candidates then see this address when they answer. Use a separate mailbox if you can. ${PRODUCT} changes nothing in it.`}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-line py-5">
        <div className="min-w-0 max-w-md">
          <p className="flex items-center gap-2.5 font-semibold">{query.data?.user || 'No mailbox'}<Status tone={query.data ? (query.data.error ? 'bad' : 'active') : 'neutral'}>{query.data ? (query.data.error ? 'Problem' : 'Connected') : 'Not connected'}</Status></p>
          {query.data && <p className="mt-1 text-slate">{query.data.error || (query.data.checkedAt ? `Last read ${formatAgo(query.data.checkedAt)}` : '')}</p>}
        </div>
        <div className="flex gap-2">
          {query.data && <Button size="sm" look="secondary" busy={check.isPending} onClick={() => check.mutate()}>Read now</Button>}
          <Button size="sm" look="secondary" onClick={() => setOpen(true)}>{query.data ? 'Change' : 'Connect a mailbox'}</Button>
          {query.data && <Confirm title="Disconnect the mailbox?" body="Applications already collected stay. New emails are no longer read." confirm="Disconnect" onConfirm={() => disconnect.mutateAsync()} trigger={(ask) => <Button size="sm" look="quiet" className="text-red hover:bg-red-tint" onClick={ask}>Disconnect</Button>} />}
        </div>
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Connect a mailbox">
        <Form submit="Connect" onSubmit={(v) => connect.mutateAsync({ host: v.host, user: v.user, password: v.password })}>
          <p className="text-slate">Only emails that arrive from now on are read.</p>
          <Input label="Mail server" name="host" list="mail-servers" placeholder="imap.gmail.com" defaultValue={query.data?.host} hint="Its IMAP address." />
          <datalist id="mail-servers">{PROVIDERS.map(([name, host]) => <option key={host} value={host}>{name}</option>)}</datalist>
          <Input label="User name" name="user" autoComplete="off" defaultValue={query.data?.user} hint="Usually the email address." />
          <Input label="Password" name="password" type="password" autoComplete="off" hint="Gmail needs an app password: Google account, Security, App passwords." />
        </Form>
      </Dialog>
    </Section>
  );
}
