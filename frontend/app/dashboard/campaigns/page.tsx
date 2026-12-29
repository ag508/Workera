'use client';

import { useQuery } from '@tanstack/react-query';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Load, PageHeader, RowLink, Status, Table } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import { formatDateTime } from '@/lib/format';
import { CAMPAIGN } from '@/lib/labels';
import { useCan } from '@/lib/session';

export default function CampaignsPage() {
  const can = useCan();
  const query = useQuery({ queryKey: ['campaigns'], queryFn: team.campaigns.list, refetchInterval: (q) => (q.state.data?.some((c) => c.status === 'sending') ? 3000 : false) });
  const create = can.write && <ButtonLink href="/dashboard/campaigns/new">New campaign</ButtonLink>;
  return (
    <>
      <PageHeader title="Campaigns">{create}</PageHeader>
      <Load query={query} empty={(d) => !d.length && <Empty title="No campaigns yet" action={create}>Tell past applicants about a new job, or invite people with a certain skill to apply.</Empty>}>
        {(all) => (
          <Table head={['Campaign', 'Status', { label: 'Sent', right: true }, { label: 'Failed', right: true }, 'When']}>
            {all.map((c) => (
              <tr key={c.id}>
                <td><RowLink href={`/dashboard/campaigns/${c.id}`} sub={c.subject}>{c.name}</RowLink></td>
                <td><Status tone={CAMPAIGN[c.status].tone}>{CAMPAIGN[c.status].label}</Status></td>
                <td className="tabular text-right">{c.status === 'draft' ? '' : `${c.sentCount} of ${c.totalRecipients}`}</td>
                <td className="tabular text-right">{c.failedCount || ''}</td>
                <td className="whitespace-nowrap">{c.sentAt ? formatDateTime(c.sentAt) : c.scheduledAt ? formatDateTime(c.scheduledAt) : <span className="text-slate">Not planned</span>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Load>
    </>
  );
}
