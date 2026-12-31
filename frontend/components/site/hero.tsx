'use client';

import { Check, FileText, Video } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Mark } from '@/components/brand/logo';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { PRODUCT } from '@/lib/company';

const Small = ({ children }: { children: ReactNode }) => <span className="mt-0.5 block text-xs text-slate">{children}</span>;
const Person = ({ initials, className }: { initials: string; className?: string }) => (
  <span className={cn('grid size-8 place-items-center rounded-full border-2 border-white text-xs font-bold', className)}>{initials}</span>
);

/** The way of one position through Workeon. The ribbon, the travelling label and the text below share this list. */
const STAGES: { name: string; fold: string; text: string; card: ReactNode }[] = [
  { name: 'Request', fold: 'bg-mint text-deep', text: 'A manager asks for a position. The budget is reserved and the right people are asked to approve, in the right order.', card: <><span className="flex items-center justify-between">Finance <Check className="size-4 text-forest" strokeWidth={3} /></span><Small>$95,000 reserved</Small></> },
  { name: 'Job', fold: 'bg-green text-deep', text: 'One click turns the approved request into a job on your careers page, with its own application form and links to share.', card: <><span className="flex items-center gap-2"><span className="size-2 rounded-full bg-green" />Published</span><Small>On your careers page</Small></> },
  { name: 'Applicants', fold: 'bg-forest text-white', text: 'Resumes are read and compared with the job. You see who fits, what is missing, and where they found you.', card: <><span className="flex items-center gap-2"><FileText className="size-4 text-forest" />29 people</span><span className="mt-2 block h-1.5 rounded-sm bg-mist"><span className="block h-full w-[92%] rounded-sm bg-green" /></span><Small>Best match 92%</Small></> },
  { name: 'Interviews', fold: 'bg-mint text-deep', text: 'Invitations go out with a meeting link. Afterwards the feedback waits next to the application, ready for the decision.', card: <><span className="flex items-center gap-2"><Video className="size-4 text-forest" />Thu, 10:00</span><span className="mt-2 flex gap-1"><Person initials="JW" className="bg-mint text-deep" /><Person initials="ML" className="bg-forest text-white" /></span></> },
  { name: 'Offer', fold: 'bg-forest text-white', text: 'The offer is sent, read and accepted online. No attachments and no guessing whether it arrived.', card: <><span className="font-display text-lg font-extrabold">$92,000</span><Small>Accepted by Jonas</Small></> },
  { name: 'Hired', fold: 'bg-green text-deep', text: 'The position is filled, the budget is booked and the job closes itself. Analytics already knows how long it took.', card: <><span className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-forest text-white"><Check className="size-3" strokeWidth={4} /></span>1 of 1 filled</span><Small>In 19 days</Small></> },
];
const LAST = STAGES.length - 1;

export function Hero() {
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState(0);
  const [touring, setTouring] = useState(true);

  // The position travels through once. After that, or after a click, the visitor decides.
  useEffect(() => {
    if (!touring) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => {
      if (still) { setSeen(LAST); setTouring(false); return; }
      if (at === LAST) { setTouring(false); return; }
      setAt(at + 1);
      setSeen(at + 1);
    }, still ? 0 : at === 0 ? 1500 : 850);
    return () => clearTimeout(timer);
  }, [at, touring]);

  const choose = (i: number) => { setTouring(false); setSeen(LAST); setAt(i); };

  return (
    <section className="flex flex-col justify-between overflow-hidden bg-deep pt-14 text-white lg:min-h-[min(calc(100dvh-4.5rem),56rem)] lg:pt-[clamp(2.5rem,7vh,5rem)]">
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <h1 className="max-w-5xl text-[clamp(2.75rem,7.4vw,6rem)] leading-[0.98] font-black tracking-[-0.035em]">From headcount request to signed offer</h1>
        <div className="mt-7 flex flex-wrap items-end justify-between gap-x-12 gap-y-7">
          <p className="max-w-xl text-lg text-mint">{PRODUCT} is hiring and applicant tracking software for the whole way: approvals and budget, jobs and careers page, applicants, interviews and offers. Your team, your approvers and your candidates all look at the same thing.</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink size="lg" look="secondary" href="/register">Create a company account</ButtonLink>
            <ButtonLink size="lg" look="quiet" href="#how" className="text-white shadow-[inset_0_0_0_1px_var(--color-green)] hover:bg-forest-dark">See how it works</ButtonLink>
          </div>
        </div>
      </div>

      {/* Wide screens: the ribbon runs across the whole page */}
      <div className="relative mt-20 pr-8 max-lg:hidden">
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-8 left-0 z-10">
          <div className="flex w-1/6 justify-center transition-transform duration-700 ease-[cubic-bezier(.5,0,.1,1)]" style={{ transform: `translateX(${at * 100}%)` }}>
            <span className="-mt-6 flex h-12 items-center gap-2.5 rounded-full bg-white pr-5 pl-4 font-semibold whitespace-nowrap text-ink shadow-float"><Mark className="h-5" />Product Designer</span>
          </div>
        </div>
        <div role="group" aria-label="Stages of a hire" className="flex h-56 [--fold:26px] [--tip:52px] xl:[--fold:32px] xl:[--tip:64px]">
          {STAGES.map((s, i) => (
            <button
              key={s.name}
              type="button"
              aria-pressed={i === at}
              onClick={() => choose(i)}
              style={{ '--after': `${i * 0.14}s` } as React.CSSProperties}
              className={cn('unfold-mask relative flex flex-1 animate-unfold flex-col items-center pt-11 text-left transition-[filter] hover:brightness-[1.07] focus-visible:brightness-110 focus-visible:-outline-offset-8 focus-visible:outline-current', s.fold, i > 0 && '-ml-[23px] xl:-ml-[29px]', i === 0 ? 'fold-first' : i === LAST ? 'fold-arrow' : i % 2 ? 'fold-up' : 'fold-down')}
            >
              <span className={cn('w-32 xl:w-40', i === LAST && 'xl:-translate-x-1')}>
                <span className="block font-display text-lg font-extrabold xl:text-xl">{s.name}</span>
                {i <= seen && <span className={cn('mt-3 block animate-pop rounded-md bg-white px-3 py-3 text-sm font-semibold text-ink transition-shadow xl:px-3.5', i === at && 'shadow-float')}>{s.card}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="mx-auto min-h-32 w-full max-w-6xl px-8 pt-7 pb-10 max-lg:hidden">
        <p key={at} aria-live={touring ? 'off' : 'polite'} className="max-w-3xl animate-show text-lg text-mint"><strong className="font-semibold text-white">{STAGES[at].name}.</strong> {STAGES[at].text}</p>
      </div>

      {/* Small screens: the same ribbon, folding downwards */}
      <ol className="mt-14 mb-14 grid gap-1 pr-5 lg:hidden">
        {STAGES.map((s, i) => (
          <li key={s.name} style={{ '--after': `${0.1 + i * 0.14}s`, clipPath: i % 2 ? 'polygon(0 0,calc(100% - 26px) 0,100% 100%,0 100%)' : 'polygon(0 0,100% 0,calc(100% - 26px) 100%,0 100%)' } as React.CSSProperties} className={cn('unfold-mask flex min-h-24 animate-unfold items-center justify-between gap-4 py-3 pr-11 pl-5 sm:pl-8', s.fold)}>
            <span className="font-display text-xl font-extrabold">{s.name}</span>
            <span style={{ '--after': `${0.5 + i * 0.25}s` } as React.CSSProperties} className="w-44 shrink-0 animate-pop rounded-md bg-white px-3.5 py-2.5 text-sm font-semibold text-ink">{s.card}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
