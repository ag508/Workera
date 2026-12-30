'use client';

import { useQuery } from '@tanstack/react-query';
import { ButtonLink } from '@/components/ui/button';
import { CopyLine } from '@/components/ui/copy';
import { Load, Section } from '@/components/ui/display';
import { Form, Input } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';

export function CompanySettings() {
  const query = useQuery({ queryKey: ['company'], queryFn: team.company.get });
  const save = useAction(team.company.update, { done: 'Careers page updated', quiet: true });
  return (
    <Load query={query}>
      {(c) => (
        <div className="grid max-w-2xl gap-10">
          <Form submit="Save" aside={<ButtonLink look="quiet" href={`/careers/${c.slug}`} external>Open careers page</ButtonLink>} onSubmit={(v) => save.mutateAsync(v)}>
            <Input label="Company name" name="name" maxLength={120} defaultValue={c.name} />
            <Input label="Headline" name="tagline" optional maxLength={200} defaultValue={c.tagline || ''} hint="One sentence on why people work with you." />
            <Input label="Logo" name="logoUrl" type="url" optional pattern="https://.*" defaultValue={c.logoUrl || ''} hint="Address of an image, starting with https://" />
          </Form>
          <Section title="Address"><div className="border-y border-line"><CopyLine label="Your careers page" value={`${location.origin}/careers/${c.slug}`} /></div></Section>
        </div>
      )}
    </Load>
  );
}
