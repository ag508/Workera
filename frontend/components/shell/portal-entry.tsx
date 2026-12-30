'use client';

import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Load } from '@/components/ui/display';
import { Form, Input } from '@/components/ui/form';
import { site } from '@/lib/api/portal';
import type { Company } from '@/lib/api/types';
import { lastCompany, useMounted } from '@/lib/session';
import { EntryTitle } from './entry';

/** Candidate accounts belong to one company, so the portal has to know which. */
export function WithCompany({ children }: { children: (company: Company, change: () => void) => ReactNode }) {
  const given = useSearchParams().get('company');
  const mounted = useMounted();
  const [chosen, setChosen] = useState<string | null>();
  const slug = chosen === undefined ? given || (mounted ? lastCompany.get() : null) : chosen;
  const query = useQuery({ queryKey: ['public-company', slug], queryFn: () => site.company(slug!), enabled: !!slug });
  useEffect(() => {
    if (query.data) lastCompany.set(query.data.slug);
  }, [query.data]);

  if (!mounted) return null;
  if (!slug || query.isError) {
    return (
      <>
        <EntryTitle title="Which company did you apply to?">Each company keeps its own candidate accounts.</EntryTitle>
        <Form
          submit="Continue"
          onSubmit={async (v) => {
            // People paste the whole address of the careers page as often as its last part.
            const name = v.company.replace(/[?#].*$/, '').replace(/^.*\/careers\/([^/]+).*$/, '$1').trim().toLowerCase();
            await site.company(name);
            setChosen(name);
          }}
        >
          <Input label="Company" name="company" autoFocus defaultValue={slug || ''} hint="Paste the address of its careers page, or just the last part. For example, type demo for …/careers/demo." />
        </Form>
      </>
    );
  }
  return <Load query={query}>{(company) => <>{children(company, () => setChosen(null))}<p className="mt-8 border-t border-line pt-5 text-slate">Not {company.name}? <Button look="quiet" size="sm" onClick={() => setChosen(null)}>Choose another company</Button></p></>}</Load>;
}
