'use client';

import { Load, Section } from '@/components/ui/display';
import { Form, Input } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';
import { useMe } from '@/lib/session';

export function PasswordForm({ change }: { change: (body: object) => Promise<unknown> }) {
  const save = useAction(change, { done: 'Password changed', quiet: true });
  return (
    <Form
      className="max-w-md"
      submit="Change password"
      onSubmit={async ({ currentPassword, newPassword }, form) => {
        await save.mutateAsync({ currentPassword, newPassword });
        form.reset();
      }}
    >
      <Input label="Current password" name="currentPassword" type="password" autoComplete="current-password" />
      <Input label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} hint="At least 8 characters." />
    </Form>
  );
}

export function Profile() {
  const me = useMe();
  const save = useAction(team.account.update, { done: 'Profile saved', quiet: true });
  return (
    <div className="grid gap-12">
      <Load query={me}>
        {(user) => (
          <Form className="max-w-2xl" submit="Save profile" onSubmit={(v) => save.mutateAsync(v)}>
            <div className="grid gap-5 sm:grid-cols-2">
              <Input label="First name" name="firstName" defaultValue={user.firstName} /><Input label="Last name" name="lastName" defaultValue={user.lastName} />
              <Input label="Job title" name="jobTitle" optional defaultValue={user.jobTitle || ''} /><Input label="Phone" name="phone" type="tel" optional defaultValue={user.phone || ''} />
            </div>
            <Input label="Email" value={user.email} readOnly disabled hint="Your email is your sign-in and cannot be changed." />
          </Form>
        )}
      </Load>
      <Section title="Password"><PasswordForm change={team.account.changePassword} /></Section>
    </div>
  );
}
