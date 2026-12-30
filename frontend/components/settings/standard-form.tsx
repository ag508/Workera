'use client';

import { useQuery } from '@tanstack/react-query';
import { FormEditor } from '@/components/domain/form-editor';
import { Load, Section } from '@/components/ui/display';
import { team } from '@/lib/api/team';

export function StandardForm() {
  const query = useQuery({ queryKey: ['forms', 'template'], queryFn: team.forms.template });
  return (
    <Section title="Standard application form" note="New jobs start with a copy of this. Jobs that already have a form keep it.">
      <div className="pt-3"><Load query={query}>{(form) => <FormEditor key={form.id} form={form} />}</Load></div>
    </Section>
  );
}
