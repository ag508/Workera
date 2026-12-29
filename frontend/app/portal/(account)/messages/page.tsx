'use client';

import { useQuery } from '@tanstack/react-query';
import { Empty, Load, PageHeader } from '@/components/ui/display';
import { Form, Textarea } from '@/components/ui/form';
import { portal } from '@/lib/api/portal';
import type { Message } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useAction } from '@/lib/query';
import { useCandidate } from '@/lib/session';

export default function MyMessagesPage() {
  const query = useQuery({ queryKey: ['my-messages'], queryFn: portal.messages.list });
  return (
    <>
      <PageHeader title="Messages" />
      <Load query={query} empty={(d) => !d.data.length && <Empty title="No messages yet">When a recruiter writes to you, you can read and answer it here.</Empty>}>
        {({ data }) => <ul className="divide-y divide-line border-y border-line">{data.map((m) => <Thread key={m.id} message={m} />)}</ul>}
      </Load>
    </>
  );
}

function Thread({ message: m }: { message: Message }) {
  const email = useCandidate().data?.email;
  const read = useAction(() => portal.messages.markRead(m.id), { quiet: true });
  const reply = useAction((text: string) => portal.messages.reply(m.id, text), { done: 'Reply sent', quiet: true });
  return (
    <li>
      <details onToggle={(e) => e.currentTarget.open && m.unread && read.mutate()} className="group">
        <summary className="flex list-none items-baseline justify-between gap-4 py-4 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0"><span className={cn('block truncate text-base', m.unread ? 'font-bold' : 'font-medium')}>{m.unread && <span className="mr-2 inline-block size-2 rounded-full bg-green align-middle" />}{m.subject}{m.unread && <span className="sr-only"> (unread)</span>}</span><span className="block truncate text-slate group-open:hidden">{m.preview || m.content}</span></span>
          <span className="shrink-0 text-slate">{formatDateTime(m.createdAt)}</span>
        </summary>
        <ol className="mb-6 grid gap-4">
          {[m, ...[...(m.replies || [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))].map((x) => (
            <li key={x.id} className={cn('max-w-[85%] rounded-lg px-4 py-3', x.senderEmail === email ? 'justify-self-end rounded-br-sm bg-tint' : 'rounded-bl-sm bg-mist')}>
              <p className="mb-1 text-xs text-slate"><span className="font-semibold text-ink">{x.senderEmail === email ? 'You' : x.senderName}</span> {formatDateTime(x.createdAt)}</p>
              <p className="break-words whitespace-pre-line">{x.content}</p>
            </li>
          ))}
        </ol>
        <Form className="mb-6" submit="Send reply" onSubmit={async (v, form) => { await reply.mutateAsync(v.content); form.reset(); }}><Textarea label="Reply" name="content" rows={3} /></Form>
      </details>
    </li>
  );
}
