import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { SiteFooter } from '@/components/site/footer';
import { ButtonLink } from '@/components/ui/button';
import { PRODUCT } from '@/lib/company';

const SECTIONS = [['How it works', '/#how'], ['Features', '/#features'], ['For candidates', '/#candidates'], ['Analytics', '/#analytics'], ['Questions', '/#questions']] as const;

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div id="top" className="flex min-h-dvh flex-col bg-white">
      <header className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex h-18 w-full max-w-6xl items-center justify-between gap-6 px-5 sm:px-8">
          <Link href="/" aria-label={`${PRODUCT}, home`}><Logo /></Link>
          <nav aria-label="Main" className="flex gap-7 font-medium text-slate max-lg:hidden">
            {SECTIONS.map(([label, href]) => <Link key={href} href={href} className="hover:text-ink">{label}</Link>)}
          </nav>
          <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
            <ButtonLink look="quiet" href="/login">Sign in</ButtonLink>
            <ButtonLink href="/register" className="max-[24rem]:hidden">Create account</ButtonLink>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
