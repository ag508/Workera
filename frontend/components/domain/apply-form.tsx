'use client';

import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Prose } from '@/components/ui/display';
import { Checkbox, Form, Input, Notice, Select, Textarea } from '@/components/ui/form';
import { session, toUpload, type Upload } from '@/lib/api/client';
import { site } from '@/lib/api/portal';
import type { FormField, PublicForm } from '@/lib/api/types';
import { useCandidate, useMounted } from '@/lib/session';

const INPUT_TYPE: Partial<Record<FormField['type'], string>> = { email: 'email', phone: 'tel', number: 'number', date: 'date' };
const COMPLETE: Record<string, string> = { firstName: 'given-name', lastName: 'family-name', email: 'email', phone: 'tel' };

export function ApplyForm({ form, company }: { form: PublicForm; company?: string }) {
  const source = useSearchParams().get('source');
  const signedIn = useMounted() && !!session.token('candidate');
  const account = useCandidate(signedIn);
  const me = account.data?.tenantId === form.tenantId ? account.data : undefined;
  const [sent, setSent] = useState<{ email: string }>();
  const [filled, setFilled] = useState<'yes' | 'unreadable'>();
  const [problem, setProblem] = useState('');
  const resume = useRef<Upload | undefined>(undefined);

  const fields = [...form.fields].sort((a, b) => a.order - b.order);
  const fileField = fields.find((f) => f.type === 'file');
  const signIn = company && `/portal/login?company=${company}&next=${encodeURIComponent(typeof location === 'undefined' ? '/' : location.pathname + location.search)}`;

  if (!form.acceptingApplications) return <Empty title="This job is closed">It does not take applications any more.</Empty>;
  if (sent) {
    return (
      <div>
        <h2 className="text-xl">Your application has arrived</h2>
        <Prose className="mt-3">{form.thankYouMessage || `We will write to ${sent.email} when there is news.`}</Prose>
        {company && (
          <div className="mt-7 flex flex-wrap gap-3">
            {me ? <ButtonLink href="/portal/applications">See my applications</ButtonLink> : <ButtonLink href={`/portal/register?company=${company}&email=${encodeURIComponent(sent.email)}`}>Follow it online</ButtonLink>}
            <ButtonLink look="secondary" href={`/careers/${company}`}>More jobs</ButtonLink>
          </div>
        )}
      </div>
    );
  }
  if (form.settings.requireLogin && !me) {
    if (signedIn && account.isPending) return null;
    return <Empty title="Sign in to apply" action={signIn && company && <><ButtonLink href={signIn}>Sign in</ButtonLink><ButtonLink look="secondary" href={signIn.replace('/login', '/register')}>Create an account</ButtonLink></>}>This company takes applications from candidates with an account.</Empty>;
  }
  if (signedIn && account.isPending) return null;

  /** Saves typing: contact details still empty are filled from the resume. */
  async function read(file: File | undefined, element: HTMLFormElement) {
    resume.current = undefined;
    setProblem('');
    setFilled(undefined);
    if (!file) return;
    const upload = await toUpload(file).catch(() => undefined);
    if (!upload) return;
    resume.current = upload;
    // A file that cannot be used at all is reported here, not only after everything is filled in.
    const read = await site.readResume(upload).catch((e: Error) => { setProblem(e.message); });
    const person = read?.personalInfo;
    let any = false;
    for (const [key, value] of Object.entries(person || {})) {
      const input = element.elements.namedItem(key);
      if (input instanceof HTMLInputElement && !input.value && value) {
        input.value = value;
        any = true;
      }
    }
    setFilled(any ? 'yes' : read && !read.readable ? 'unreadable' : undefined);
  }

  const known: Record<string, string | null | undefined> = me ? { firstName: me.firstName, lastName: me.lastName, email: me.email, phone: me.phone, linkedin: me.linkedinUrl, linkedinUrl: me.linkedinUrl, portfolio: me.portfolioUrl, portfolioUrl: me.portfolioUrl, location: me.location } : {};

  return (
    <Form
      submit="Send application"
      onSubmit={async (values, element) => {
        const all = new FormData(element);
        const data: Record<string, unknown> = {};
        for (const f of fields) {
          if (f.type === 'file') continue;
          data[f.id] = f.type === 'multiselect' ? all.getAll(f.id) : f.type === 'checkbox' ? all.has(f.id) : values[f.id];
          if (f.type === 'multiselect' && f.required && !(data[f.id] as string[]).length) throw new Error(`Choose at least one answer to "${f.label}".`);
        }
        const file = all.get('resume') as File | null;
        const upload = file?.size ? resume.current || (await toUpload(file)) : undefined;
        await site.submit({ slug: form.slug, data, coverLetter: values.coverLetter || undefined, resume: upload, source: source || (me ? 'portal' : 'careers') });
        setSent({ email: values.email });
        window.scrollTo({ top: 0 });
      }}
    >
      {form.welcomeMessage && <Prose>{form.welcomeMessage}</Prose>}
      {signIn && !me && <p className="text-slate">Applied here before? <a className="font-semibold text-forest hover:underline" href={signIn}>Sign in</a> and your details are filled in.</p>}
      {(fileField || form.settings.collectResume !== false) && (
        <Input label={fileField?.label || 'Resume'} name="resume" type="file" accept=".pdf,.docx,.txt" className="py-2" optional={!fileField?.required || !!me?.resumeUrl} hint={me?.resumeUrl ? 'Without a file here, we send the resume from your profile.' : 'PDF, Word or text, up to 10 MB'} onChange={(e) => read(e.target.files?.[0], e.target.form!)} />
      )}
      {problem && <Notice tone="bad">{problem}</Notice>}
      {filled === 'yes' && <Notice>We filled in your details from the resume. Please check them.</Notice>}
      {filled === 'unreadable' && <Notice tone="warning">This file has no text we can read, perhaps because it is a scan. The team can still open it, but a version with text helps them find you.</Notice>}
      {fields.filter((f) => f.type !== 'file').map((f) => <Question key={f.id} field={f} value={known[f.id]} fixed={!!me && f.id === 'email'} />)}
      {form.settings.collectCoverLetter && !fields.some((f) => f.id === 'coverLetter') && <Textarea label="Cover letter" name="coverLetter" optional rows={7} />}
      <p className="text-xs text-slate">Your answers go to the company that offers this job. See the <a href="/privacy" className="underline">privacy policy</a>.</p>
    </Form>
  );
}

function Question({ field: f, value, fixed }: { field: FormField; value?: string | null; fixed?: boolean }) {
  const common = { label: f.label, name: f.id, optional: !f.required };
  if (f.type === 'textarea') return <Textarea {...common} placeholder={f.placeholder} defaultValue={value || ''} />;
  if (f.type === 'select') return <Select {...common} placeholder="Choose" defaultValue="" choices={f.options || []} />;
  if (f.type === 'checkbox') return <Checkbox name={f.id} label={f.label} required={f.required} />;
  if (f.type === 'radio' || f.type === 'multiselect') {
    return (
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">{f.label}{!f.required && <span className="font-normal text-slate"> (optional)</span>}</legend>
        {(f.options || []).map((o) => <Checkbox key={o} type={f.type === 'radio' ? 'radio' : 'checkbox'} name={f.id} value={o} label={o} required={f.type === 'radio' && f.required} />)}
      </fieldset>
    );
  }
  return <Input {...common} type={INPUT_TYPE[f.type] || 'text'} step={f.type === 'number' ? 'any' : undefined} autoComplete={COMPLETE[f.id]} placeholder={f.placeholder} defaultValue={value || ''} readOnly={fixed} hint={fixed ? 'From your account' : undefined} />;
}
