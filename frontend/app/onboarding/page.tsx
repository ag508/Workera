'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Entry, EntryTitle } from '@/components/shell/entry';
import { Button } from '@/components/ui/button';
import { Load } from '@/components/ui/display';
import { Form, Input, Select } from '@/components/ui/form';
import { request } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';
import { useMe, useSignedIn } from '@/lib/session';
import { PRODUCT } from '@/lib/company';

const put = (path: string, body: object) => request(`/users/onboarding/${path}`, { as: 'team', method: 'PUT', body });

export default function OnboardingPage() {
  const signedIn = useSignedIn('team', '/login');
  return <Entry home="/dashboard">{signedIn && <Steps />}</Entry>;
}

function Steps() {
  const router = useRouter();
  const me = useMe();
  const [step, setStep] = useState<'you' | 'company'>('you');
  const finish = useAction(team.account.finishOnboarding);
  const done = me.data?.onboardingCompleted;
  useEffect(() => {
    if (done) router.replace('/dashboard');
  }, [done, router]);

  return (
    <Load query={me}>
      {(user) =>
        step === 'you' ? (
          <>
            <EntryTitle title={`Welcome, ${user.firstName || 'there'}`}>Two short steps. Candidates see your name when you write to them.</EntryTitle>
            <Form
              key="you"
              submit="Continue"
              onSubmit={async (values) => {
                await put('profile', values);
                setStep('company');
              }}
            >
              <div className="grid gap-5 sm:grid-cols-2">
                <Input label="First name" name="firstName" defaultValue={user.firstName} />
                <Input label="Last name" name="lastName" defaultValue={user.lastName} />
              </div>
              <Input label="Job title" name="jobTitle" optional defaultValue={user.jobTitle || ''} />
              <Input label="Phone" name="phone" type="tel" optional defaultValue={user.phone || ''} />
            </Form>
          </>
        ) : (
          <>
            <EntryTitle title="About your company">The name appears on your careers page and in emails to candidates.</EntryTitle>
            <Form
              key="company"
              submit={`Open ${PRODUCT}`}
              aside={<Button look="quiet" onClick={() => setStep('you')}>Back</Button>}
              onSubmit={async (values) => {
                await put('company', Object.fromEntries(Object.entries(values).filter(([, v]) => v)));
                await finish.mutateAsync();
              }}
            >
              <Input label="Company name" name="companyName" defaultValue={user.companyName || ''} />
              <Input label="Website" name="companyWebsite" type="url" optional placeholder="https://" defaultValue={user.companyWebsite || ''} />
              <div className="grid gap-5 sm:grid-cols-2">
                <Select label="People" name="companySize" optional placeholder="Choose" defaultValue={user.companySize || ''} choices={['1', '2-10', '11-50', '51-200', '201-1000', '1000+']} />
                <Input label="Industry" name="industry" optional defaultValue={user.industry || ''} />
              </div>
            </Form>
          </>
        )
      }
    </Load>
  );
}
