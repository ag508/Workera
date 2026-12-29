'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Empty, Load, PageHeader } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import { formatMoney } from '@/lib/format';

export default function BudgetPage() {
  const query = useQuery({ queryKey: ['requisitions', 'budget'], queryFn: team.requisitions.budget });
  return (
    <>
      <PageHeader back={{ href: '/dashboard/requisitions', label: 'Requisitions' }} title="Hiring budget" note="Submitting a requisition reserves its cost. Filling it turns the reservation into spending." />
      <Load query={query} empty={(d) => !d.costCenters.length && <Empty title="No cost centers yet">An admin adds them under Settings, Organization.</Empty>}>
        {({ costCenters }) => (
          <>
            <ul className="mb-4 flex gap-5 text-slate">
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-forest" />Used</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-mint" />Reserved</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-sm bg-mist shadow-[inset_0_0_0_1px_var(--color-line)]" />Free</li>
            </ul>
            <ul className="divide-y divide-line border-y border-line">
              {costCenters.map((c) => {
                const share = (n: number) => `${c.total ? Math.min(100, (100 * n) / c.total) : 0}%`;
                return (
                  <li key={c.id} className="py-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                      <h2 className="text-base">{c.name} <span className="font-sans text-sm font-normal text-slate">{c.code}, {c.fiscalYear}</span></h2>
                      <p className={c.available < 0 ? 'font-semibold text-red' : 'font-semibold'}>{formatMoney(c.available, c.currency)} free <span className="font-normal text-slate">of {formatMoney(c.total, c.currency)}</span></p>
                    </div>
                    <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-sm bg-mist" role="img" aria-label={`${formatMoney(c.used, c.currency)} used, ${formatMoney(c.reserved, c.currency)} reserved`}>
                      {c.used > 0 && <span className="bg-forest" style={{ width: share(c.used) }} title={`Used: ${formatMoney(c.used, c.currency)}`} />}
                      {c.reserved > 0 && <span className="rounded-r-sm bg-mint" style={{ width: share(c.reserved) }} title={`Reserved: ${formatMoney(c.reserved, c.currency)}`} />}
                    </div>
                    <p className="mt-2 text-slate">{formatMoney(c.used, c.currency)} used, {formatMoney(c.reserved, c.currency)} reserved</p>
                    {c.requisitions.some((r) => r.reserved > 0) && (
                      <ul className="mt-3 grid gap-1">
                        {c.requisitions.filter((r) => r.reserved > 0).map((r) => <li key={r.id} className="flex justify-between gap-4"><Link href={`/dashboard/requisitions/${r.id}`} className="hover:underline">{r.jobTitle}, {r.requisitionNumber}</Link><span className="tabular">{formatMoney(r.reserved, c.currency)}</span></li>)}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Load>
    </>
  );
}
