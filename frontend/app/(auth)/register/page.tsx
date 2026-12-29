'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EntryTitle, textLink } from '@/components/shell/entry';
import { Button } from '@/components/ui/button';
import { Form, Input } from '@/components/ui/form';
import { session } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';

export default function RegisterPage() {
  const router = useRouter();
  const [details, setDetails] = useState<{ email: string; firstName: string; lastName: string; companyName: string }>();
  const resend = useAction(team.account.sendCode, { done: 'A new code is on its way' });

  if (!details) {
    return (
      <>
        <EntryTitle title="Create a company account">You become its first admin and can invite your team afterwards.</EntryTitle>
        <Form
          key="details"
          submit="Send me a code"
          onSubmit={async (values) => {
            await team.account.sendCode({ email: values.email, firstName: values.firstName });
            setDetails(values as unknown as typeof details);
          }}
        >
          <Input label="Company" name="companyName" autoComplete="organization" maxLength={120} autoFocus />
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="First name" name="firstName" autoComplete="given-name" />
            <Input label="Last name" name="lastName" autoComplete="family-name" />
          </div>
          <Input label="Work email" name="email" type="email" autoComplete="email" hint="We send a code to check that it is yours." />
        </Form>
        <p className="mt-8 border-t border-line pt-5 text-slate">Already have an account? <Link href="/login" className={textLink}>Sign in</Link></p>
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
          const { accessToken } = await team.account.register({ ...details, otpCode, password });
          session.start('team', accessToken);
          router.replace('/onboarding');
        }}
      >
        <CodeInput />
        <Input label="Choose a password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." />
      </Form>
      <Button look="quiet" className="mt-6 -ml-4" onClick={() => setDetails(undefined)}>Use a different email</Button>
    </>
  );
}

function CodeInput() {
  return <Input label="Code" name="otpCode" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} title="Six digits" autoFocus className="tabular text-base tracking-[0.3em]" />;
}
