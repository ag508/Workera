'use client';

import { useState } from 'react';
import { formatDay, formatNumber } from '@/lib/format';

/** Amounts over time, one hue. Long periods are summed by week so that bars stay readable. */
export function Trend({ points, unit }: { points: { date: string; count: number }[]; unit: (n: number) => string }) {
  const [at, setAt] = useState<number>();
  const byWeek = points.length > 45;
  const bars = byWeek
    ? points.reduce<{ from: string; to: string; count: number }[]>((all, p, i) => {
        if (i % 7 === 0) all.push({ from: p.date, to: p.date, count: 0 });
        all[all.length - 1].to = p.date;
        all[all.length - 1].count += p.count;
        return all;
      }, [])
    : points.map((p) => ({ from: p.date, to: p.date, count: p.count }));
  const most = Math.max(0, ...bars.map((b) => b.count));
  const step = most <= 4 ? 1 : Math.ceil(most / 4);
  const top = Math.max(step, Math.ceil(most / step) * step);
  const lines = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const label = (b: { from: string; to: string }) => (b.from === b.to ? formatDay(b.from) : `${formatDay(b.from)} to ${formatDay(b.to)}`);

  return (
    <figure>
      <div className="flex gap-3">
        <div className="tabular relative h-52 w-6 text-right text-xs text-slate" aria-hidden>
          {lines.map((n) => <span key={n} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(100 * n) / top}%` }}>{formatNumber(n)}</span>)}
        </div>
        <div className="relative h-52 flex-1" onMouseLeave={() => setAt(undefined)}>
          {lines.map((n) => <span key={n} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(100 * n) / top}%` }} aria-hidden />)}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {bars.map((b, i) => (
              <div key={b.from} tabIndex={0} role="img" aria-label={`${label(b)}: ${unit(b.count)}`} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(undefined)} className="group flex h-full flex-1 items-end justify-center">
                <span className="block w-full max-w-6 rounded-t-[4px] bg-forest group-hover:bg-green" style={{ height: `${(100 * b.count) / top}%` }} />
              </div>
            ))}
          </div>
          {at !== undefined && bars[at] && (
            <div className="pointer-events-none absolute -top-2 z-10 rounded-md bg-white px-3 py-2 whitespace-nowrap shadow-float" style={{ left: `${(100 * (at + 0.5)) / bars.length}%`, transform: `translateX(-${(100 * (at + 0.5)) / bars.length}%)` }}>
              <span className="block font-semibold">{unit(bars[at].count)}</span><span className="block text-xs text-slate">{label(bars[at])}</span>
            </div>
          )}
        </div>
      </div>
      {bars.length > 0 && <div className="mt-2 flex justify-between pl-9 text-xs text-slate" aria-hidden><span>{formatDay(bars[0].from)}</span><span>{formatDay(bars[bars.length - 1].to)}</span></div>}
      <details className="mt-3"><summary className="text-xs font-semibold text-forest">Show as a table</summary>
        <table className="mt-2 text-left"><thead><tr><th className="pr-8 font-medium text-slate">{byWeek ? 'Week' : 'Day'}</th><th className="font-medium text-slate">Count</th></tr></thead><tbody>{bars.filter((b) => b.count).map((b) => <tr key={b.from}><td className="pr-8">{label(b)}</td><td className="tabular text-right">{b.count}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

/** Named amounts, longest bar first or in the order given. The numbers are written out, so colour carries nothing alone. */
export function Bars({ rows }: { rows: { label: string; value: number; note?: string }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  return (
    <dl className="grid gap-3 [--room:3rem] sm:[--room:12rem]">
      {rows.map((r) => (
        <div key={r.label} title={`${r.label}: ${formatNumber(r.value)}`} className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 max-sm:grid-cols-[6.5rem_minmax(0,1fr)]">
          <dt className="truncate">{r.label}</dt>
          <dd className="flex items-center gap-2.5">
            <span className="h-4 min-w-0.5 rounded-r-[4px] bg-forest" style={{ width: `calc((100% - var(--room)) * ${r.value / most})` }} aria-hidden />
            <span className="tabular whitespace-nowrap"><span className="font-semibold">{formatNumber(r.value)}</span>{r.note && <span className="text-slate max-sm:hidden"> {r.note}</span>}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
