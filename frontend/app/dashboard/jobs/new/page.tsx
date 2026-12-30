'use client';

import { useRouter } from 'next/navigation';
import { JobForm } from '@/components/domain/job-form';
import { PageHeader } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';

export default function NewJobPage() {
  const router = useRouter();
  const create = useAction(team.jobs.create, { done: 'Draft saved. Publish it when it is ready.', quiet: true, then: (job) => router.push(`/dashboard/jobs/${job.id}?tab=description`) });
  return (
    <>
      <PageHeader back={{ href: '/dashboard/jobs', label: 'Jobs' }} title="New job" note="Saved as a draft. Candidates see it only after you publish it." />
      <JobForm submit="Save draft" onSave={create.mutateAsync} />
    </>
  );
}
