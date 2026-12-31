'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/labels';
import { Button } from './button';
import { PRODUCT } from '@/lib/company';

/** Puts the name of what is open, such as a person or a job, on the browser tab. */
function useTabTitle(name?: string) {
  useEffect(() => {
    if (!name) return;
    const wanted = `${name} | ${PRODUCT}`;
    const apply = () => { if (document.title !== wanted) document.title = wanted; };
    apply();
    // Next.js may still write the general title of the page after this one.
    const watcher = new MutationObserver(apply);
    watcher.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watcher.disconnect();
  }, [name]);
}

/** `tab` names the page on the browser tab when that differs from its heading; false leaves the tab alone. */
export function PageHeader({ title, tab, children, back, note }: { title: ReactNode; tab?: string | false; children?: ReactNode; back?: { href: string; label: string }; note?: ReactNode }) {
  useTabTitle(tab === false ? undefined : (tab ?? (typeof title === 'string' ? title : undefined)));
  return (
    <header className="mb-7">
      {back && (
        <Link href={back.href} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden />{back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-[-0.015em]">{title}</h1>
          {note && <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-slate">{note}</div>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </header>
  );
}

export function Section({ title, action, children, className, note }: { title: string; action?: ReactNode; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-4">
        <div>
          <h2 className="text-lg">{title}</h2>
          {note && <p className="mt-0.5 max-w-prose text-slate">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Loading, failure and emptiness, handled the same way on every page. */
export function Load<D>({ query, children, empty, rows = 4 }: {
  query: UseQueryResult<D, Error>; children: (data: D) => ReactNode; empty?: (data: D) => ReactNode | false; rows?: number;
}) {
  if (query.data !== undefined) return <>{(empty && empty(query.data)) || children(query.data)}</>;
  if (query.isError) {
    return (
      <Empty title="This could not be loaded" action={<Button look="secondary" onClick={() => query.refetch()}>Try again</Button>}>
        {query.error.message}
      </Empty>
    );
  }
  return (
    <div role="status" aria-label="Loading" className="grid animate-[appear_.3s_.25s_both] gap-3 py-2">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-11 animate-pulse rounded-md bg-mist" style={{ width: `${100 - i * 9}%` }} />)}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1 rounded-lg bg-mist px-6 py-7">
      <p className="font-display text-base font-bold">{title}</p>
      {children && <div className="max-w-prose text-slate">{children}</div>}
      {action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

const TONE: Record<Tone, string> = {
  neutral: 'bg-mist text-slate',
  active: 'bg-tint text-forest-dark',
  good: 'bg-forest text-white',
  warning: 'bg-amber-tint text-amber',
  bad: 'bg-red-tint text-red',
};
export function Status({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', TONE[tone])}>{children}</span>;
}

export function Tags({ values, limit = 99 }: { values?: string[] | null; limit?: number }) {
  if (!values?.length) return null;
  const rest = values.length - limit;
  return (
    <span className="flex flex-wrap gap-1.5">
      {values.slice(0, limit).map((v, i) => <span key={`${v}${i}`} className="rounded-sm bg-mist px-2 py-0.5 text-xs font-medium">{v}</span>)}
      {rest > 0 && <span className="px-1 py-0.5 text-xs text-slate">and {rest} more</span>}
    </span>
  );
}

/** Rows link through their first cell; the whole row follows it. */
export function Table({ head, children, className }: { head: (string | { label: string; right?: boolean; hide?: boolean })[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn('relative -mx-2 overflow-x-auto px-2', className)}>
      <table className="w-full border-collapse text-left [&_td]:py-3 [&_td]:pr-5 [&_td:last-child]:pr-0 [&_th]:pr-5 [&_th:last-child]:pr-0">
        <thead>
          <tr className="border-b border-line-strong/50 text-slate">
            {head.map((h) => {
              const cell = typeof h === 'string' ? { label: h } : h;
              return (
                <th key={cell.label} scope="col" className={cn('pb-2 font-medium whitespace-nowrap', 'right' in cell && cell.right && 'text-right')}>
                  {'hide' in cell && cell.hide ? <span className="sr-only">{cell.label}</span> : cell.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function RowLink({ href, children, sub }: { href: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <span className="block min-w-40">
      <Link href={href} className="font-semibold underline-offset-3 hover:underline">{children}</Link>
      {sub && <span className="block text-slate">{sub}</span>}
    </span>
  );
}

export function Facts({ items, className }: { items: [string, ReactNode][]; className?: string }) {
  const known = items.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false);
  return (
    <dl className={cn('grid gap-x-8 gap-y-4 sm:grid-cols-2', className)}>
      {known.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-slate">{label}</dt>
          <dd className="mt-0.5 font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Tabs({ value, onChange, items }: { value: string; onChange: (value: string) => void; items: { value: string; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="mb-6 flex gap-6 overflow-x-auto border-b border-line">
      {items.map((item) => (
        <button
          key={item.value}
          role="tab"
          type="button"
          aria-selected={item.value === value}
          onClick={() => onChange(item.value)}
          className={cn('-mb-px border-b-[3px] border-transparent pb-2.5 font-semibold whitespace-nowrap text-slate hover:text-ink', item.value === value && 'border-green text-ink')}
        >
          {item.label}
          {item.count !== undefined && <span className="tabular ml-1.5 font-medium text-slate">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Pages({ page, total, onChange }: { page: number; total: number; onChange: (page: string) => void }) {
  if (total <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-5 flex items-center gap-3">
      <Button look="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(String(page - 1))}>Previous</Button>
      <span className="tabular text-slate">Page {page} of {total}</span>
      <Button look="secondary" size="sm" disabled={page >= total} onClick={() => onChange(String(page + 1))}>Next</Button>
    </nav>
  );
}

/** Plain text written by people, with its line breaks and without its markup. */
export function Prose({ children, className }: { children?: string | null; className?: string }) {
  if (!children) return null;
  const blocks = children.replace(/\r/g, '').split(/\n{2,}/);
  return (
    <div className={cn('grid max-w-[68ch] gap-3 text-base text-ink', className)}>
      {blocks.map((block, i) => {
        const lines = block.split('\n').filter((l) => l.trim());
        const heading = /^#{1,4}\s+(.*)/.exec(lines[0] || '');
        const rest = heading ? lines.slice(1) : lines;
        const clean = (l: string) => l.replace(/\*\*(.+?)\*\*/g, '$1');
        const list = rest.length > 0 && rest.every((l) => /^\s*[-*•]\s/.test(l));
        return (
          <div key={i} className="grid gap-2">
            {heading && <h3 className="mt-2 text-lg">{clean(heading[1])}</h3>}
            {list ? (
              <ul className="grid list-disc gap-1 pl-5 marker:text-green">{rest.map((l, n) => <li key={n}>{clean(l.replace(/^\s*[-*•]\s+/, ''))}</li>)}</ul>
            ) : rest.length > 0 && <p className="whitespace-pre-line">{clean(rest.join('\n'))}</p>}
          </div>
        );
      })}
    </div>
  );
}
