import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplyForm } from '@/components/domain/apply-form';
import { Entry, EntryTitle } from '@/components/shell/entry';
import { site } from '@/lib/api/portal';
import { orNotFound } from '@/lib/careers';

export const metadata: Metadata = { title: { absolute: 'Apply' }, robots: { index: false } };

/** Direct links to a form, as shared in earlier versions. */
export default async function DirectFormPage({ params }: { params: Promise<{ slug: string }> }) {
  const form = await orNotFound(site.form((await params).slug));
  return (
    <Entry>
      <EntryTitle title={form.job?.title || form.title}>{form.job?.company || form.description}</EntryTitle>
      <Suspense><ApplyForm form={form} /></Suspense>
    </Entry>
  );
}
