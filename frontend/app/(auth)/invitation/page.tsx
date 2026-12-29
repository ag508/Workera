'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EntryTitle, textLink } from '@/components/shell/entry';
import { Form, Input } from '@/components/ui/form';
import { session } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import { useMounted } from '@/lib/session';

/** Where the link in an invitation leads. */
export default function InvitationPage() {
  const router = useRouter();
  if (!useMounted()) return null;
  const link = new URLSearchParams(window.location.hash.slice(1));
  const email = link.get('email');
  const token = link.get('token');
  if (!email || !token) {
    return (
      <EntryTitle title="This link is not complete">
        Open it again from the email, or <Link href="/forgot-password" className={textLink}>ask for a code</Link> to choose your password.
      </EntryTitle>
    );
  }
  return (
    <>
      <EntryTitle title="Choose a password">You will sign in with {email}.</EntryTitle>
      <Form
        submit="Start"
        aside={<Link href="/forgot-password" className={textLink}>Use a code instead</Link>}
        onSubmit={async ({ password }) => {
          const { accessToken } = await team.account.acceptInvitation({ email, token, password });
          session.start('team', accessToken);
          router.replace('/dashboard');
        }}
      >
        <Input label="Password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." autoFocus />
      </Form>
    </>
  );
}
