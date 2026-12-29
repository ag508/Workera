import type { Metadata } from 'next';
import { Applicants } from '@/components/domain/applicants';
import { PageHeader } from '@/components/ui/display';

export const metadata: Metadata = { title: 'Applicants' };

export default function ApplicationsPage() {
  return (
    <>
      <PageHeader title="Applicants" back={{ href: '/dashboard/jobs', label: 'Jobs' }} />
      <Applicants />
    </>
  );
}
