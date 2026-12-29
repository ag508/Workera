'use client';

import { useQuery } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MessageDialog } from '@/components/domain/message-dialog';
import { Button, IconButton } from '@/components/ui/button';
import { Empty, Load, PageHeader, Tabs } from '@/components/ui/display';
import { Form, SearchBox, Textarea } from '@/components/ui/form';
import { Confirm } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { Message } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatAgo, formatDateTime } from '@/lib/format';
import { useAction, useParam } from '@/lib/query';
import { useMe } from '@/lib/session';

/** The other side of the conversation, whoever wrote first. */
const other = (m: Message, me?: string) => (m.senderEmail === me ? { name: m.recipientName || m.recipientEmail, email: m.recipientEmail } : { name: m.senderName, email: m.senderEmail });

export default function InboxPage() {
  const me = useMe().data;
  const [view, setView] = useParam('view', 'inbox');
  const [search, setSearch] = useParam('q');
  const [open, setOpen] = useParam('messageId');
  const [writing, setWriting] = useState(false);
  const filters = { search, archived: view === 'archive' || undefined, unread: view === 'unread' || undefined, starred: view === 'starred' || undefined };
  const query = useQuery({ queryKey: ['messages', filters], queryFn: () => team.messages.list(filters), placeholderData: (old) => old });
  return (
    <>
      <PageHeader title="Inbox"><Button onClick={() => setWriting(true)}>New message</Button></PageHeader>
      <Tabs value={view} onChange={(v) => { setView(v); }} items={[{ value: 'inbox', label: 'Inbox' }, { value: 'unread', label: 'Unread' }, { value: 'starred', label: 'Starred' }, { value: 'archive', label: 'Archive' }]} />
      <div className="grid gap-x-10 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className={cn(open && 'max-lg:hidden')}>
          <SearchBox className="mb-3 w-full" value={search} onSearch={setSearch} placeholder="Search messages" />
          <Load query={query} empty={(d) => !d.data.length && <Empty title={view === 'inbox' ? 'No messages yet' : 'Nothing here'}>{view === 'inbox' && 'Conversations with candidates and colleagues are kept here.'}</Empty>}>
            {({ data }) => (
              <ul className="-mx-2">
                {data.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => setOpen(m.id)} aria-current={m.id === open || undefined} className={cn('block w-full rounded-md px-3 py-3 text-left hover:bg-mist', m.id === open && 'bg-mist')}>
                      <span className="flex items-baseline justify-between gap-3">
                        <span className={cn('truncate', m.unread ? 'font-bold' : 'font-medium')}>{m.unread && <><span className="mr-2 inline-block size-2 rounded-full bg-green align-middle" /><span className="sr-only">Unread, </span></>}{other(m, me?.email).name}</span>
                        <span className="shrink-0 text-xs text-slate">{formatAgo(m.replies?.at(-1)?.createdAt || m.createdAt)}</span>
                      </span>
                      <span className="block truncate">{m.subject}</span>
                      <span className="block truncate text-slate">{m.replies?.at(-1)?.content || m.preview || m.content}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Load>
        </div>
        {open ? <Thread key={open} id={open} onClose={() => setOpen('')} /> : <p className="hidden pt-14 text-center text-slate lg:block">Choose a message to read it.</p>}
      </div>
      <MessageDialog open={writing} onClose={() => setWriting(false)} />
    </>
  );
}

function Thread({ id, onClose }: { id: string; onClose: () => void }) {
  const me = useMe().data;
  const query = useQuery({ queryKey: ['messages', id], queryFn: () => team.messages.get(id) });
  const read = useAction(team.messages.markRead, { quiet: true });
  const star = useAction(team.messages.star);
  const archive = useAction((archived: boolean) => team.messages.archive(id, archived), { done: (_, a) => (a ? 'Archived' : 'Back in the inbox'), then: onClose });
  const remove = useAction(() => team.messages.remove(id), { done: 'Message deleted', then: onClose });
  const reply = useAction((text: string) => team.messages.reply(id, text), { done: 'Reply sent', quiet: true });
  const unread = query.data?.unread;
  const markRead = read.mutate;
  useEffect(() => {
    if (unread) markRead(id);
  }, [unread, id, markRead]);

  return (
    <div className="lg:border-l lg:border-line lg:pl-10">
      <Button look="quiet" size="sm" className="mb-3 -ml-3 lg:hidden" onClick={onClose}>All messages</Button>
      <Load query={query}>
        {(m) => (
          <>
            <div className="flex items-start justify-between gap-4">
              <div><h2 className="text-xl">{m.subject}</h2><p className="mt-1 text-slate">With {other(m, me?.email).name}{m.jobTitle && `, about ${m.jobTitle}`}</p></div>
              <div className="flex">
                <IconButton label={m.starred ? 'Remove star' : 'Star'} onClick={() => star.mutate(id)}><Star className={cn(m.starred && 'fill-green text-green')} /></IconButton>
                <IconButton label={m.archived ? 'Move to inbox' : 'Archive'} onClick={() => archive.mutate(!m.archived)}>{m.archived ? <ArchiveRestore /> : <Archive />}</IconButton>
                <Confirm title="Delete this conversation?" body="It leaves your inbox. The other person keeps their copy, and it comes back if they write again." confirm="Delete" onConfirm={() => remove.mutateAsync()} trigger={(ask) => <IconButton label="Delete" onClick={ask}><Trash2 /></IconButton>} />
              </div>
            </div>
            <ol className="my-7 grid gap-5">
              {[m, ...[...(m.replies || [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))].map((x) => (
                <li key={x.id} className={cn('max-w-[85%] rounded-lg px-4 py-3', x.senderEmail === me?.email ? 'justify-self-end rounded-br-sm bg-tint' : 'rounded-bl-sm bg-mist')}>
                  <p className="mb-1 text-xs text-slate"><span className="font-semibold text-ink">{x.senderEmail === me?.email ? 'You' : x.senderName}</span> {formatDateTime(x.createdAt)}</p>
                  <p className="break-words whitespace-pre-line">{x.content}</p>
                </li>
              ))}
            </ol>
            <Form submit="Send reply" onSubmit={async (v, form) => { await reply.mutateAsync(v.content); form.reset(); }}><Textarea label="Reply" name="content" rows={4} /></Form>
          </>
        )}
      </Load>
    </div>
  );
}
