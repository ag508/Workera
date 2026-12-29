import Link from 'next/link';
import type { ApplicationStatus, Stage } from '@/lib/api/types';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { APPLICATION_LABEL, STAGES } from '@/lib/labels';

// The logo's three greens in turn, ending on the arrow's.
const FOLDS = [
  'bg-mint text-deep',
  'bg-green text-deep',
  'bg-forest text-white',
  'bg-mint text-deep',
  'bg-forest text-white',
  'bg-green text-deep',
];

/** The hiring pipeline as one folded strip. Each fold opens the people in that stage. */
export function PipelineRibbon({ counts, href }: { counts: Partial<Record<ApplicationStatus, number>>; href: (stage: Stage) => string }) {
  return (
    <nav aria-label="Pipeline" className="-mx-4 overflow-x-auto px-4 pb-1 [--fold:26px]">
      <ol className="flex min-w-[44rem]">
        {STAGES.map((stage, i) => (
          <li key={stage} className={cn('min-w-0 flex-1', i > 0 && '-ml-[24px]')}>
            <Link
              href={href(stage)}
              className={cn(
                'relative flex h-28 flex-col justify-center transition-[filter] hover:brightness-[1.06] focus-visible:brightness-110',
                FOLDS[i],
                i === 0 ? 'fold-first rounded-l-lg pl-7' : i === STAGES.length - 1 ? 'fold-arrow pl-11' : i % 2 ? 'fold-up pl-11' : 'fold-down pl-11',
              )}
            >
              <span className="tabular font-display text-2xl leading-none font-extrabold">{formatNumber(counts[stage] || 0)}</span>
              <span className="mt-1.5 text-sm font-medium">{APPLICATION_LABEL[stage]}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The same strip in small: how far one application has come. */
export function StageMark({ status, reached = 0, label = APPLICATION_LABEL[status], className }: {
  status: ApplicationStatus; reached?: number; label?: string; className?: string;
}) {
  const at = STAGES.indexOf(status as Stage);
  const ended = at < 0;
  const upTo = ended ? reached : at;
  return (
    <span className={cn('inline-flex items-center gap-2 whitespace-nowrap', className)}>
      <svg viewBox="0 0 66 12" className="h-3 w-[66px] shrink-0" aria-hidden>
        {STAGES.map((stage, i) => {
          const x = i * 10.4;
          const last = i === STAGES.length - 1;
          const shape = last
            ? `M${x + 3.5} 0h5l5 6-5 6H${x}z`
            : i % 2
              ? `M${x + 3.5} 0h6l3.5 12H${x}z`
              : `M${x} 0h13l-3.5 12h-6z`;
          const fill = i > upTo ? 'fill-line' : ended ? 'fill-stone' : i % 3 === 0 ? 'fill-mint' : i % 3 === 1 ? 'fill-green' : 'fill-forest';
          return <path key={stage} d={shape} className={cn(fill, last && i <= upTo && !ended && 'fill-green')} />;
        })}
      </svg>
      <span className={cn('text-sm', ended && 'text-slate')}>{label}</span>
    </span>
  );
}
