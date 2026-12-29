'use client';

import { PasswordForm } from '@/components/settings/profile';
import { Button } from '@/components/ui/button';
import { PageHeader, Section } from '@/components/ui/display';
import { Form, Input, Textarea } from '@/components/ui/form';
import { Confirm } from '@/components/ui/overlay';
import { save as saveFile, session, toUpload } from '@/lib/api/client';
import { portal } from '@/lib/api/portal';
import { splitList } from '@/lib/format';
import { useAction } from '@/lib/query';
import { useCandidate } from '@/lib/session';

export default function MyProfilePage() {
  const me = useCandidate().data!;
  const save = useAction(portal.account.update, { done: 'Profile saved', quiet: true });
  const upload = useAction(async (file: File) => portal.account.importResume(await toUpload(file)), { done: (r) => (r.readable ? 'Resume saved and your profile updated from it' : 'Resume saved. It has no text we can read, so please fill in your profile yourself.'), quiet: true });
  const open = useAction(() => portal.account.resume(me.resumeUrl!));
  const exportData = useAction(portal.account.exportData, { then: (data) => saveFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'my-data.json') });
  const erase = useAction(portal.account.erase, {
    then: () => {
      session.end('candidate');
      // A full reload, so that nothing about the deleted account stays in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/');
    },
  });
  const field = (name: 'headline' | 'location' | 'phone' | 'currentTitle' | 'currentCompany' | 'yearsOfExperience' | 'linkedinUrl' | 'githubUrl' | 'portfolioUrl', label: string, type = 'text') => <Input label={label} name={name} type={type} optional defaultValue={me[name] ?? ''} />;
  return (
    <>
      <PageHeader title="Your profile" note="Used to fill in applications and to suggest jobs." />
      <div className="grid max-w-2xl gap-14">
        <Section title="Resume" action={me.resumeUrl && <Button size="sm" look="secondary" busy={open.isPending} onClick={() => open.mutate()}>Download</Button>}>
          <Form submit={me.resumeUrl ? 'Replace resume' : 'Upload resume'} onSubmit={(_, form) => upload.mutateAsync(new FormData(form).get('resume') as File)}>
            <Input label="File" name="resume" type="file" accept=".pdf,.docx,.txt" className="py-2" hint="PDF, Word or text, up to 10 MB. Details found in it are added to your profile." />
          </Form>
        </Section>
        <Section title="About you">
          <Form key={JSON.stringify(me)} submit="Save profile" onSubmit={(v) => save.mutateAsync({ ...v, skills: splitList(v.skills) })}>
            <div className="grid gap-5 sm:grid-cols-2"><Input label="First name" name="firstName" defaultValue={me.firstName} /><Input label="Last name" name="lastName" defaultValue={me.lastName} />{field('phone', 'Phone', 'tel')}{field('location', 'Location')}{field('currentTitle', 'Current position')}{field('currentCompany', 'Current company')}{field('yearsOfExperience', 'Years of experience')}</div>
            {field('headline', 'Headline')}
            <Input label="Skills" name="skills" optional hint="Separate with commas" defaultValue={me.skills?.join(', ')} />
            <Textarea label="About" name="bio" optional rows={4} defaultValue={me.bio || ''} />
            {field('linkedinUrl', 'LinkedIn', 'url')}{field('githubUrl', 'GitHub', 'url')}{field('portfolioUrl', 'Portfolio', 'url')}
          </Form>
        </Section>
        <Section title="Password"><PasswordForm change={portal.account.changePassword} /></Section>
        <Section title="Your data" note="Download everything this company stores about you, or have it deleted.">
          <div className="mt-2 flex flex-wrap gap-2">
            <Button look="secondary" busy={exportData.isPending} onClick={() => exportData.mutate()}>Download my data</Button>
            <Confirm title="Delete your account?" body="Your profile, resumes, applications and messages at this company are removed for good, and running applications end." confirm="Delete everything" onConfirm={() => erase.mutateAsync()} trigger={(ask) => <Button look="quiet" className="text-red hover:bg-red-tint" onClick={ask}>Delete my account</Button>} />
          </div>
        </Section>
      </div>
    </>
  );
}
