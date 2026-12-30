'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Entry, EntryTitle, textLink } from '@/components/shell/entry';
import { WithCompany } from '@/components/shell/portal-entry';
import { Button } from '@/components/ui/button';
import { Form, Input } from '@/components/ui/form';
import { session } from '@/lib/api/client';
import { portal } from '@/lib/api/portal';
import type { Company } from '@/lib/api/types';
import { useAction } from '@/lib/query';
import { safeNext } from '@/lib/session';

export default function PortalRegisterPage() {
  return <Entry><WithCompany>{(company) => <Register company={company} />}</WithCompany></Entry>;
}

function Register({ company }: { company: Company }) {
  const router = useRouter();
  const params = useSearchParams();
  const [details, setDetails] = useState<{ email: string; firstName: string; lastName: string }>();
  const send = (d: { email: string; firstName: string }) => portal.account.sendCode({ email: d.email, firstName: d.firstName, tenantId: company.id });
  const resend = useAction(send, { done: 'A new code is on its way' });
  if (!details) {
    return (
      <>
        <EntryTitle title={`Create your account with ${company.name}`}>Use the email you applied with, and your applications are here already.</EntryTitle>
        <Form key="details" submit="Send me a code" aside={<Link href="/portal/login" className={textLink}>I have an account</Link>} onSubmit={async (v) => { await send(v as unknown as { email: string; firstName: string }); setDetails(v as unknown as typeof details); }}>
          <div className="grid gap-5 sm:grid-cols-2"><Input label="First name" name="firstName" autoComplete="given-name" maxLength={80} autoFocus /><Input label="Last name" name="lastName" autoComplete="family-name" maxLength={80} /></div>
          <Input label="Email" name="email" type="email" autoComplete="email" defaultValue={params.get('email') || ''} />
        </Form>
      </>
    );
  }
  return (
    <>
      <EntryTitle title="Check your email">We sent a six-digit code to {details.email}.</EntryTitle>
      <Form
        key="code"
        submit="Create account"
        aside={<Button look="quiet" busy={resend.isPending} onClick={() => resend.mutate(details)}>Send a new code</Button>}
        onSubmit={async ({ otpCode, password }) => {
          const { accessToken } = await portal.account.register({ ...details, otpCode, password, tenantId: company.id });
          session.start('candidate', accessToken);
          router.replace(safeNext(params.get('next'), '/portal/applications'));
        }}
      >
        <Input label="Code" name="otpCode" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} title="Six digits" autoFocus className="tabular text-base tracking-[0.3em]" />
        <Input label="Choose a password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." />
      </Form>
      <Button look="quiet" className="mt-6 -ml-4" onClick={() => setDetails(undefined)}>Use a different email</Button>
    </>
  );
}
