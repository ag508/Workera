'use client';

import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Empty, Load } from '@/components/ui/display';
import { Dialog } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import { cn } from '@/lib/cn';
import { formatAgo } from '@/lib/format';
import { useAction } from '@/lib/query';

export function Notifications() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const query = useQuery({ queryKey: ['notifications'], queryFn: team.notifications.list, refetchInterval: 60_000 });
  const read = useAction(team.notifications.read);
  const readAll = useAction(team.notifications.readAll);
  const clear = useAction(team.notifications.clearRead, { done: 'Read notifications removed' });
  const unread = query.data?.unreadCount || 0;

  return (
    <>
      <IconButton label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setOpen(true)} className="relative hover:bg-white">
        <Bell />
        {unread > 0 && <span className="tabular absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-forest px-1 text-[0.65rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </IconButton>
      <Dialog open={open} onClose={() => setOpen(false)} title="Notifications">
        <Load query={query} empty={(d) => d.data.length === 0 && <Empty title="Nothing new">Applications, replies and approvals that concern you appear here.</Empty>}>
          {({ data }) => (
            <>
              <ul className="-mx-3 grid">
                {data.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left hover:bg-mist"
                      onClick={() => {
                        if (!item.isRead) read.mutate(item.id);
                        if (item.link) router.push(item.link);
                        setOpen(false);
                      }}
                    >
                      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', item.isRead ? 'bg-transparent' : 'bg-green')} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{item.title}{!item.isRead && <span className="sr-only"> (unread)</span>}</span>
                        <span className="block text-slate">{item.description}</span>
                      </span>
                      <span className="shrink-0 text-xs text-slate">{formatAgo(item.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <Button look="secondary" size="sm" disabled={!unread} onClick={() => readAll.mutate()}>Mark all as read</Button>
                <Button look="quiet" size="sm" disabled={data.every((n) => !n.isRead)} onClick={() => clear.mutate()}>Remove read</Button>
              </div>
            </>
          )}
        </Load>
      </Dialog>
    </>
  );
}
