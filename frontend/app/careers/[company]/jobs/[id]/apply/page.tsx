import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplyForm } from '@/components/domain/apply-form';
import { CareersFrame } from '@/components/shell/careers-frame';
import { PageHeader } from '@/components/ui/display';
import { site } from '@/lib/api/portal';
import { orNotFound } from '@/lib/careers';
import { notFound } from 'next/navigation';

interface Props { params: Promise<{ company: string; id: string }> }

async function load(params: Props['params']) {
  const { company: slug, id } = await params;
  const [company, form] = await Promise.all([orNotFound(site.company(slug)), orNotFound(site.jobForm(id))]);
  if (form.tenantId !== company.id) notFound();
  return { slug, id, company, form };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { company, form } = await load(params);
  return { title: { absolute: `Apply: ${form.job?.title || form.title} at ${company.name}` }, robots: { index: false } };
}

export default async function ApplyPage({ params }: Props) {
  const { slug, id, company, form } = await load(params);
  return (
    <CareersFrame company={company}>
      <div className="max-w-xl">
        <PageHeader tab={false} back={{ href: `/careers/${slug}/jobs/${id}`, label: 'Back to the job' }} title={`Apply: ${form.job?.title || form.title}`} />
        <Suspense><ApplyForm form={form} company={slug} /></Suspense>
      </div>
    </CareersFrame>
  );
}
