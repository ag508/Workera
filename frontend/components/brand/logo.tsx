import { useId } from 'react';
import { cn } from '@/lib/cn';
import { PRODUCT } from '@/lib/company';

/** The folded ribbon from the brand assets, redrawn as four strokes. */
export const STROKES = {
  first: 'M121 217 190 367',
  second: 'M190 367 262 217',
  third: 'M262 217 334 367',
  fourth: 'M334 367 424 163',
  head: 'M371 150 448 111 470 191Z',
};

export function Mark({ className, title }: { className?: string; title?: string }) {
  const shade = useId();
  return (
    <svg viewBox="88 94 400 306" className={cn('h-7 w-auto', className)} role={title ? 'img' : undefined} aria-label={title} aria-hidden={!title}>
      <defs>
        <linearGradient id={shade} gradientUnits="userSpaceOnUse" x1="334" y1="380" x2="430" y2="140">
          <stop stopColor="#17a565" />
          <stop offset="1" stopColor="#21c47b" />
        </linearGradient>
      </defs>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="59">
        <path d={STROKES.first} stroke="#21c47b" />
        <path d={STROKES.third} stroke="#74e5ab" />
        <path d={STROKES.second} stroke="#0a7a47" />
        <path d={STROKES.fourth} stroke={`url(#${shade})`} strokeLinecap="round" />
        <path d={STROKES.head} stroke="#21c47b" fill="#21c47b" strokeWidth="24" />
      </g>
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-end gap-1.5', className)}>
      <Mark />
      <span className="font-display text-[1.32rem] leading-[1.18] font-bold tracking-[-0.02em] text-stone">{PRODUCT}</span>
    </span>
  );
}
