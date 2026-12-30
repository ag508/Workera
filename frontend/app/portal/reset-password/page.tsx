'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Entry, EntryTitle } from '@/components/shell/entry';
import { ButtonLink } from '@/components/ui/button';
import { Empty } from '@/components/ui/display';
import { Form, Input } from '@/components/ui/form';
import { portal } from '@/lib/api/portal';

export default function PortalResetPasswordPage() {
  return <Entry><Reset /></Entry>;
}

function Reset() {
  const router = useRouter();
  const token = useSearchParams().get('token');
  if (!token) return <Empty title="This link is incomplete" action={<ButtonLink href="/portal/forgot-password">Get a new link</ButtonLink>}>Open it from the email again, or ask for a new one.</Empty>;
  return (
    <>
      <EntryTitle title="Choose a new password" />
      <Form submit="Set password" onSubmit={async ({ newPassword }) => { await portal.account.reset(token, newPassword); router.replace('/portal/login?reset=1'); }}>
        <Input label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." autoFocus />
      </Form>
    </>
  );
}
