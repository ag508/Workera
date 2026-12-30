'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Entry, EntryTitle, textLink } from '@/components/shell/entry';
import { WithCompany } from '@/components/shell/portal-entry';
import { Form, Input, Notice } from '@/components/ui/form';
import { session } from '@/lib/api/client';
import { portal } from '@/lib/api/portal';
import { safeNext } from '@/lib/session';

export default function PortalLoginPage() {
  return <Entry><SignIn /></Entry>;
}

function SignIn() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  return (
    <WithCompany>
      {(company) => (
        <>
          <EntryTitle title={`Your applications at ${company.name}`}>Sign in to see where they stand.</EntryTitle>
          {params.get('reset') && <Notice className="mb-5">Your new password is set. Sign in with it.</Notice>}
          <Form
            submit="Sign in"
            aside={<Link href="/portal/forgot-password" className={textLink}>Forgot your password?</Link>}
            onSubmit={async ({ email, password }) => {
              const { accessToken } = await portal.account.login({ email, password, tenantId: company.id });
              session.start('candidate', accessToken);
              router.replace(safeNext(next, '/portal/applications'));
            }}
          >
            <Input label="Email" name="email" type="email" autoComplete="email" autoFocus />
            <Input label="Password" name="password" type="password" autoComplete="current-password" />
          </Form>
          <p className="mt-8 text-slate">No account yet? <Link href={`/portal/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className={textLink}>Create one</Link>. Use the email you applied with.</p>
        </>
      )}
    </WithCompany>
  );
}
