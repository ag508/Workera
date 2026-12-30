'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Load } from '@/components/ui/display';
import { portal, site } from '@/lib/api/portal';
import { cn } from '@/lib/cn';
import { lastCompany, useCandidate, useSignedIn, useSignOut } from '@/lib/session';
import { Logo } from '../brand/logo';
import { CompanyName } from './careers-frame';

const NAV = [
  { href: '/portal/applications', label: 'Applications' },
  { href: '/portal/interviews', label: 'Interviews' },
  { href: '/portal/messages', label: 'Messages' },
  { href: '/portal/jobs', label: 'Jobs' },
  { href: '/portal/profile', label: 'Profile' },
];

export const useCompany = () => {
  const slug = lastCompany.get();
  return useQuery({ queryKey: ['public-company', slug], queryFn: () => site.company(slug!), enabled: !!slug });
};

export function PortalShell({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn('candidate', '/portal/login');
  return signedIn ? <SignedIn>{children}</SignedIn> : null;
}

function SignedIn({ children }: { children: ReactNode }) {
  const path = usePathname();
  const me = useCandidate();
  const company = useCompany().data;
  const messages = useQuery({ queryKey: ['my-messages'], queryFn: portal.messages.list, refetchInterval: 60_000 });
  const signOut = useSignOut('candidate', '/portal/login');
  const unread = messages.data?.unread || 0;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-5xl px-5 sm:px-8">
        <div className="flex h-[4.5rem] items-center justify-between gap-4">
          <Link href="/portal/applications">{company ? <CompanyName company={company} /> : <Logo />}</Link>
          <Button look="quiet" onClick={signOut}>Sign out</Button>
        </div>
        <nav aria-label="Main" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-3">
          {NAV.map(({ href, label }) => {
            const here = path.startsWith(href);
            return <Link key={href} href={href} aria-current={here ? 'page' : undefined} className={cn('flex h-9 items-center gap-2 rounded-md px-3 font-semibold whitespace-nowrap text-slate hover:text-ink', here && 'bg-white text-ink')}>{label}{label === 'Messages' && unread > 0 && <span className="tabular rounded-full bg-forest px-1.5 text-xs font-bold text-white">{unread}<span className="sr-only"> unread</span></span>}</Link>;
          })}
        </nav>
      </header>
      <main className="flex-1 rounded-t-sheet bg-white"><div className="mx-auto max-w-5xl px-5 pt-9 pb-20 sm:px-8"><Load query={me}>{() => <Suspense>{children}</Suspense>}</Load></div></main>
    </div>
  );
}
