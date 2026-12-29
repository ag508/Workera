'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Entry, EntryTitle, textLink } from '@/components/shell/entry';
import { WithCompany } from '@/components/shell/portal-entry';
import { Form, Input, Notice } from '@/components/ui/form';
import { portal } from '@/lib/api/portal';

export default function PortalForgotPasswordPage() {
  const [sent, setSent] = useState('');
  return (
    <Entry>
      <WithCompany>
        {(company) => (
          <>
            <EntryTitle title="Set a new password">For your account with {company.name}.</EntryTitle>
            {sent ? <Notice>If {sent} has an account, a link to set a new password is in its inbox.</Notice> : (
              <Form submit="Send me a link" aside={<Link href="/portal/login" className={textLink}>Back to sign in</Link>} onSubmit={async ({ email }) => { await portal.account.sendReset({ email, tenantId: company.id }); setSent(email); }}>
                <Input label="Email" name="email" type="email" autoComplete="email" autoFocus />
              </Form>
            )}
          </>
        )}
      </WithCompany>
    </Entry>
  );
}
