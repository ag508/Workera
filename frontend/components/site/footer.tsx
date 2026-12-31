import { ArrowUp } from 'lucide-react';
import Link from 'next/link';
import { Mark } from '@/components/brand/logo';
import { COMPANY, PRODUCT } from '@/lib/company';
import { Play } from './play';
import { after } from './scenes';

const LINKS = [
  ['Product', [['How it works', '/#how'], ['All features', '/#features'], ['Search by need', '/#search'], ['Analytics', '/#analytics'], ['Roles', '/#roles'], ['Data protection', '/#privacy']]],
  ['For candidates', [['What you can do', '/#candidates'], ['Follow my application', '/portal/login'], ['Create a candidate account', '/portal/register']]],
  ['For companies', [['Create a company account', '/register'], ['Sign in', '/login'], ['Set a new password', '/forgot-password'], ['Questions', '/#questions']]],
  [PRODUCT, [['Contact us', '/contact'], ['Privacy', '/privacy'], ['Terms', '/terms']]],
] as const;

// The logo's folds repeated across the page: down, up, down, up, and out through the arrow.
const FOLDS = 16;
const STEP = 86;
const COLOURS = ['#21c47b', '#0a7a47', '#74e5ab', '#0a7a47'];
const point = (i: number) => `${i * STEP - 40} ${i % 2 ? 206 : 74}`;

function Ribbon() {
  const folds = Array.from({ length: FOLDS }, (_, i) => i);
  const end = FOLDS * STEP - 40;
  const last = FOLDS * 0.09;
  return (
    <svg viewBox="0 0 1500 250" className="block w-full min-w-[56rem]" aria-hidden>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="38">
        {/* Upward folds lie on top, as in the logo */}
        {[...folds.filter((i) => i % 2 === 0), ...folds.filter((i) => i % 2)].map((i) => (
          <path key={i} d={`M${point(i)} ${point(i + 1)}`} stroke={i === FOLDS - 1 ? COLOURS[0] : COLOURS[i % 4]} pathLength={1} strokeDasharray="1 2" style={{ animation: `appear .01s ${i * 0.09}s both, draw .16s ${i * 0.09}s linear both` }} />
        ))}
        <path d={`M${end - 34} 66 ${end + 18} 34 ${end + 34} 92Z`} stroke={COLOURS[0]} fill={COLOURS[0]} strokeWidth="16" style={after(last)} className="animate-show" />
      </g>
    </svg>
  );
}

export function SiteFooter() {
  return (
    <footer className="overflow-hidden bg-deep text-white">
      <Play early className="flex justify-end pt-10"><Ribbon /></Play>
      <div className="mx-auto max-w-6xl px-5 pt-12 pb-8 sm:px-8">
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 lg:grid-cols-[1.6fr_1fr_1.2fr_1.2fr_.6fr]">
          <div className="max-lg:col-span-2">
            <p className="flex items-end gap-2"><Mark className="h-9" /><span className="font-display text-2xl leading-none font-bold tracking-[-0.02em]">{PRODUCT}</span></p>
            <p className="mt-4 max-w-64 text-base text-mint">Hiring in one line, from the request to the signed offer.</p>
          </div>
          {LINKS.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <p className="font-display text-base font-bold">{title}</p>
              <ul className="mt-4 grid gap-3">
                {links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="group relative inline-block text-mint transition-colors hover:text-white focus-visible:outline-mint">
                      {label}
                      <span aria-hidden className="absolute -bottom-1 left-0 h-[3px] w-full origin-left scale-x-0 bg-green transition-transform duration-300 [--fold:3px] fold-down group-hover:scale-x-100 group-focus-visible:scale-x-100" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-forest pt-6 text-mint">
          <p>© {new Date().getFullYear()} {COMPANY.name}</p>
          <a href="#top" className="group flex items-center gap-2 font-semibold hover:text-white focus-visible:outline-mint">Back to top<ArrowUp className="size-4 transition-transform group-hover:-translate-y-1" aria-hidden /></a>
        </div>
      </div>
    </footer>
  );
}
