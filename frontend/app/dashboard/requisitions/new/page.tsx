'use client';

import { useRouter } from 'next/navigation';
import { RequisitionForm } from '@/components/domain/requisition-form';
import { PageHeader } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';

export default function NewRequisitionPage() {
  const router = useRouter();
  const create = useAction(team.requisitions.create, { done: 'Draft saved. Submit it to start the approval.', quiet: true, then: (r) => router.push(`/dashboard/requisitions/${r.id}`) });
  return (
    <>
      <PageHeader back={{ href: '/dashboard/requisitions', label: 'Requisitions' }} title="Request headcount" note="Saved as a draft first. You see who has to approve before you submit." />
      <RequisitionForm submit="Save draft" onSave={create.mutateAsync} />
    </>
  );
}
