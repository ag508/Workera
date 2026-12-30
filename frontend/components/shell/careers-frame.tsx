import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { ButtonLink } from '@/components/ui/button';
import type { Company } from '@/lib/api/types';
import { RememberCompany } from './remember-company';

export function CompanyName({ company }: { company: Pick<Company, 'name' | 'logoUrl'> }) {
  return (
    <span className="flex items-center gap-3">
      {/* A company's logo can live on any host, which next/image would have to know in advance. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {company.logoUrl && <img src={company.logoUrl} alt="" className="h-9 max-w-40 object-contain" />}
      <span className="font-display text-lg font-bold">{company.name}</span>
    </span>
  );
}

/** The company comes first on its own careers pages; Workera signs at the bottom. */
export function CareersFrame({ company, children }: { company: Company; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <RememberCompany slug={company.slug} />
      <header className="mx-auto flex h-20 w-full max-w-5xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link href={`/careers/${company.slug}`}><CompanyName company={company} /></Link>
        <ButtonLink look="quiet" href={`/portal/applications?company=${company.slug}`}>My applications</ButtonLink>
      </header>
      <main className="flex-1 rounded-t-sheet bg-white"><div className="mx-auto max-w-5xl px-5 pt-12 pb-20 sm:px-8 sm:pt-16">{children}</div></main>
      <footer className="bg-white"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 border-t border-line px-5 py-7 text-slate sm:px-8"><span className="flex items-center gap-3">Hiring with <Logo /></span><Link href="/privacy" className="hover:text-ink">Privacy</Link></div></footer>
    </div>
  );
}
