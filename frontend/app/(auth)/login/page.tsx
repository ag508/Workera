'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { EntryTitle, textLink } from '@/components/shell/entry';
import { Form, Input, Notice } from '@/components/ui/form';
import { session } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import { safeNext } from '@/lib/session';
import { PRODUCT } from '@/lib/company';

const demo = { email: process.env.NEXT_PUBLIC_DEMO_EMAIL, password: process.env.NEXT_PUBLIC_DEMO_PASSWORD };

export default function LoginPage() {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <>
      <EntryTitle title="Sign in to your hiring team">
        Applying for a job instead? Sign in from the company&apos;s careers page or <Link href="/portal/login" className={textLink}>find it here</Link>.
      </EntryTitle>
      {params.get('reset') && <Notice className="mb-5">Your new password is set. Sign in with it.</Notice>}
      <Form
        submit="Sign in"
        aside={<Link href="/forgot-password" className={textLink}>Forgot your password?</Link>}
        onSubmit={async ({ email, password }) => {
          const { accessToken } = await team.account.login(email, password);
          session.start('team', accessToken);
          router.replace(safeNext(params.get('next'), '/dashboard'));
        }}
      >
        <Input label="Work email" name="email" type="email" autoComplete="email" defaultValue={demo.email} autoFocus />
        <Input label="Password" name="password" type="password" autoComplete="current-password" defaultValue={demo.password} />
      </Form>
      <p className="mt-8 border-t border-line pt-5 text-slate">New to {PRODUCT}? <Link href="/register" className={textLink}>Create a company account</Link></p>
    </>
  );
}
