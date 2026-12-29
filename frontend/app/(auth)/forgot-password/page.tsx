'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EntryTitle, textLink } from '@/components/shell/entry';
import { Form, Input } from '@/components/ui/form';
import { team } from '@/lib/api/team';

/** Also the page where invited teammates choose their first password. */
export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  return email ? (
    <>
      <EntryTitle title="Choose a new password">If {email} has an account, a six-digit code is in its inbox.</EntryTitle>
      <Form
        key="code"
        submit="Set password"
        onSubmit={async ({ otpCode, newPassword }) => {
          await team.account.resetPassword({ email, otpCode, newPassword });
          router.replace('/login?reset=1');
        }}
      >
        <Input label="Code" name="otpCode" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} title="Six digits" autoFocus className="tabular text-base tracking-[0.3em]" />
        <Input label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." />
      </Form>
    </>
  ) : (
    <>
      <EntryTitle title="Set a password">Use this if you forgot yours, or if a colleague invited you and you have none yet.</EntryTitle>
      <Form
        key="email"
        submit="Send me a code"
        aside={<Link href="/login" className={textLink}>Back to sign in</Link>}
        onSubmit={async (values) => {
          await team.account.sendResetCode(values.email);
          setEmail(values.email);
        }}
      >
        <Input label="Work email" name="email" type="email" autoComplete="email" autoFocus />
      </Form>
    </>
  );
}
