'use client';

import { useQuery } from '@tanstack/react-query';
import { BarChart3, Briefcase, CalendarDays, FileCheck2, Home, Inbox, Menu as MenuIcon, Plus, Send, Settings, Users, X, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { Button, IconButton } from '@/components/ui/button';
import { Empty } from '@/components/ui/display';
import { Menu } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import { cn } from '@/lib/cn';
import { fullName } from '@/lib/format';
import { ROLE } from '@/lib/labels';
import { useCan, useMe, useSignedIn, useSignOut } from '@/lib/session';
import { GlobalSearch } from './global-search';
import { Notifications } from './notifications';
import { useRealtime } from './realtime';
import { PRODUCT } from '@/lib/company';

const NAV: { href: string; label: string; icon: LucideIcon; badge?: 'approvals' | 'messages' }[] = [
  { href: '/dashboard', label: 'Overview', icon: Home },
  { href: '/dashboard/requisitions', label: 'Requisitions', icon: FileCheck2, badge: 'approvals' },
  { href: '/dashboard/jobs', label: 'Jobs', icon: Briefcase },
  { href: '/dashboard/candidates', label: 'Candidates', icon: Users },
  { href: '/dashboard/interviews', label: 'Interviews', icon: CalendarDays },
  { href: '/dashboard/inbox', label: 'Inbox', icon: Inbox, badge: 'messages' },
  { href: '/dashboard/campaigns', label: 'Campaigns', icon: Send },
  { href: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

function Navigation() {
  const path = usePathname();
  const queue = useQuery({ queryKey: ['requisitions', 'queue'], queryFn: team.requisitions.queue });
  const unread = useQuery({ queryKey: ['messages', 'unread'], queryFn: team.messages.unread, refetchInterval: 60_000 });
  const badges = { approvals: queue.data?.length || 0, messages: unread.data?.count || 0 };
  const names = { approvals: 'waiting for you', messages: 'unread' };
  return (
    <nav aria-label="Main" className="grid gap-0.5">
      {NAV.map(({ href, label, icon: Icon, badge }) => {
        const here = href === '/dashboard' ? path === href : path.startsWith(href) || (label === 'Jobs' && path.startsWith('/dashboard/applications'));
        const count = badge ? badges[badge] : 0;
        return (
          <Link key={href} href={href} aria-current={here ? 'page' : undefined} className={cn('flex h-10 items-center gap-3 rounded-md px-3 font-semibold text-slate transition-colors hover:text-ink', here && 'bg-white text-ink')}>
            <Icon className={cn('size-[18px]', here && 'text-forest')} aria-hidden />
            {label}
            {badge && count > 0 && <span className="tabular ml-auto rounded-full bg-forest px-1.5 text-xs font-bold text-white">{count}<span className="sr-only"> {names[badge]}</span></span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function TeamShell({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn('team', '/login');
  if (!signedIn) return null;
  return <SignedIn>{children}</SignedIn>;
}

function SignedIn({ children }: { children: ReactNode }) {
  const me = useMe();
  const can = useCan();
  const router = useRouter();
  const path = usePathname();
  const signOut = useSignOut('team', '/login');
  const [open, setOpen] = useState(false);
  useRealtime(me.isSuccess);

  const unfinished = me.data?.onboardingCompleted === false;
  useEffect(() => {
    if (unfinished) router.replace('/onboarding');
  }, [unfinished, router]);
  // A page opened from the drawer should not stay hidden behind it.
  const [shownPath, setShownPath] = useState(path);
  if (shownPath !== path) {
    setShownPath(path);
    setOpen(false);
  }

  if (me.isError) {
    return (
      <main className="mx-auto max-w-lg p-6 pt-24">
        <Empty title={`${PRODUCT} could not be opened`} action={<><Button onClick={() => me.refetch()}>Try again</Button><Button look="secondary" onClick={signOut}>Sign out</Button></>}>{me.error.message}</Empty>
      </main>
    );
  }
  if (!me.data || unfinished) return null;
  const user = me.data;

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[14.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <aside className={cn('fixed inset-0 z-40 bg-mist px-3 py-4 lg:sticky lg:top-0 lg:z-auto lg:block lg:h-dvh lg:overflow-y-auto', !open && 'hidden')}>
        <div className="mb-7 flex items-center justify-between px-3 pt-1">
          <Link href="/dashboard" aria-label={`${PRODUCT}, overview`}><Logo /></Link>
          <IconButton label="Close menu" className="lg:hidden" onClick={() => setOpen(false)}><X /></IconButton>
        </div>
        <Navigation />
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <div className="flex h-[4.5rem] items-center gap-2 px-4 lg:px-0 lg:pr-6">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}><MenuIcon /></IconButton>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5">
            {can.write && (
              <Menu
                trigger={<Button aria-label="New" icon={<Plus />} className="px-3"><span className="hidden sm:inline">New</span></Button>}
                items={[
                  { label: 'Job', onSelect: () => router.push('/dashboard/jobs/new') },
                  { label: 'Candidate', onSelect: () => router.push('/dashboard/candidates?add=1') },
                  { label: 'Requisition', onSelect: () => router.push('/dashboard/requisitions/new') },
                  { label: 'Campaign', onSelect: () => router.push('/dashboard/campaigns/new') },
                ]}
              />
            )}
            <Notifications />
            <Menu
              trigger={
                <button type="button" aria-label="Your account" className="grid size-9 place-items-center rounded-full bg-mint text-sm font-bold text-deep">
                  {(user.firstName?.[0] || user.email[0]).toUpperCase()}{user.lastName?.[0]?.toUpperCase()}
                </button>
              }
              header={<><p className="font-semibold">{fullName(user)}</p><p className="text-xs text-slate">{user.email}</p><p className="text-xs text-slate">{ROLE[user.role].label}</p></>}
              items={[
                { label: 'Your profile', onSelect: () => router.push('/dashboard/settings') },
                { label: 'Sign out', onSelect: signOut },
              ]}
            />
          </div>
        </div>
        <main id="main" className="flex-1 bg-white px-4 pt-7 pb-16 max-lg:rounded-t-sheet sm:px-8 lg:rounded-tl-sheet lg:px-10 lg:pt-9">
          <div className="mx-auto max-w-6xl"><Suspense>{children}</Suspense></div>
        </main>
      </div>
    </div>
  );
}
