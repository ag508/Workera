'use client';

import { useRouter } from 'next/navigation';
import { CampaignForm } from '@/components/domain/campaign-form';
import { PageHeader } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';

export default function NewCampaignPage() {
  const router = useRouter();
  const create = useAction(team.campaigns.create, { done: 'Draft saved. Nothing is sent yet.', quiet: true, then: (c) => router.push(`/dashboard/campaigns/${c.id}`) });
  return (
    <>
      <PageHeader back={{ href: '/dashboard/campaigns', label: 'Campaigns' }} title="New campaign" note="One email to many candidates, each addressed personally." />
      <CampaignForm submit="Save draft" onSave={create.mutateAsync} />
    </>
  );
}
