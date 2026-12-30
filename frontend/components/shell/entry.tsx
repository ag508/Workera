import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';

/** The frame of every page someone meets before they are signed in. */
export function Entry({ children, aside, home = '/', brand }: { children: ReactNode; aside?: ReactNode; home?: string; brand?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-[4.5rem] items-center justify-between px-5 sm:px-8">
        <Link href={home}>{brand || <Logo />}</Link>
        {aside}
      </header>
      <main className="flex-1 rounded-t-sheet bg-white px-5 pt-12 pb-16 sm:px-8 sm:pt-20">
        <div className="mx-auto w-full max-w-md"><Suspense>{children}</Suspense></div>
      </main>
    </div>
  );
}

export function EntryTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-extrabold tracking-[-0.015em]">{title}</h1>
      {children && <p className="mt-2 text-base text-slate">{children}</p>}
    </div>
  );
}

export const textLink = 'font-semibold text-forest underline-offset-3 hover:underline';
