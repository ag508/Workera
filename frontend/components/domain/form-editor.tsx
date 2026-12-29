'use client';

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Form, Input, Select, Textarea } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import type { ApplicationForm, FieldType, FormField } from '@/lib/api/types';
import { useAction } from '@/lib/query';

const TYPES: Record<FieldType, string> = {
  text: 'Short text', textarea: 'Long text', number: 'Number', date: 'Date', select: 'One choice, as a list', radio: 'One choice, as buttons',
  multiselect: 'Several choices', checkbox: 'Yes or no', email: 'Email', phone: 'Phone', file: 'Resume file',
};
const WITH_OPTIONS: FieldType[] = ['select', 'radio', 'multiselect'];
/** Needed to know who applied, so they can be neither removed nor made optional. */
const CONTACT = ['firstName', 'lastName', 'email'];

export function FormEditor({ form }: { form: ApplicationForm }) {
  const [fields, setFields] = useState<FormField[]>(() => [...form.fields].sort((a, b) => a.order - b.order));
  const save = useAction((body: object) => team.forms.update(form.id, body), { done: 'Application form saved', quiet: true });
  const change = (id: string, next: Partial<FormField>) => setFields(fields.map((f) => (f.id === id ? { ...f, ...next } : f)));
  const shift = (index: number, by: number) => {
    const next = [...fields];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setFields(next);
  };

  return (
    <Form
      className="max-w-3xl"
      submit="Save form"
      onSubmit={async (v) => {
        for (const f of fields) {
          if (!f.label.trim()) throw new Error('Every question needs a text.');
          if (WITH_OPTIONS.includes(f.type) && !f.options?.some((o) => o.trim())) throw new Error(`Add the choices for "${f.label}".`);
        }
        await save.mutateAsync({
          fields: fields.map((f, order) => ({ ...f, order, options: f.options?.map((o) => o.trim()).filter(Boolean) })),
          settings: { collectResume: !!v.collectResume, collectCoverLetter: !!v.collectCoverLetter, requireLogin: !!v.requireLogin },
          welcomeMessage: v.welcomeMessage,
          thankYouMessage: v.thankYouMessage,
        });
      }}
    >
      <ol className="divide-y divide-line border-y border-line">
        {fields.map((f, i) => {
          const fixed = CONTACT.includes(f.id);
          return (
            <li key={f.id} className="grid gap-3 py-4">
              <div className="flex flex-wrap items-end gap-3">
                <Input wide="flex-1 basis-56" label={fixed ? 'Asked of everyone' : 'Question'} value={f.label} onChange={(e) => change(f.id, { label: e.target.value })} />
                {!fixed && <Select wide="w-52" label="Answer" value={f.type} onChange={(e) => change(f.id, { type: e.target.value as FieldType })} choices={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />}
                <div className="flex">
                  <IconButton label={`Move ${f.label} up`} disabled={!i} onClick={() => shift(i, -1)} className="disabled:opacity-30"><ArrowUp /></IconButton>
                  <IconButton label={`Move ${f.label} down`} disabled={i === fields.length - 1} onClick={() => shift(i, 1)} className="disabled:opacity-30"><ArrowDown /></IconButton>
                  <IconButton label={`Remove ${f.label}`} disabled={fixed} onClick={() => setFields(fields.filter((x) => x.id !== f.id))} className="disabled:opacity-30"><Trash2 /></IconButton>
                </div>
              </div>
              {WITH_OPTIONS.includes(f.type) && <Textarea label="Choices" hint="One per line" rows={3} value={(f.options || []).join('\n')} onChange={(e) => change(f.id, { options: e.target.value.split('\n') })} />}
              {!fixed && <Checkbox label="An answer is required" checked={f.required} onChange={(e) => change(f.id, { required: e.target.checked })} />}
            </li>
          );
        })}
      </ol>
      <div>
        <Button look="secondary" onClick={() => setFields([...fields, { id: `question_${crypto.randomUUID().slice(0, 8)}`, label: '', type: 'text', required: false, order: fields.length }])}>Add a question</Button>
      </div>
      <div className="grid gap-3">
        <Checkbox name="collectResume" label="Ask for a resume" defaultChecked={form.settings.collectResume !== false} />
        <Checkbox name="collectCoverLetter" label="Ask for a cover letter" defaultChecked={!!form.settings.collectCoverLetter} />
        <Checkbox name="requireLogin" label="Only candidates with an account can apply" hint="Leave this off to get more applications." defaultChecked={!!form.settings.requireLogin} />
      </div>
      <Textarea label="Text above the form" name="welcomeMessage" optional rows={3} defaultValue={form.welcomeMessage || ''} />
      <Textarea label="Text after applying" name="thankYouMessage" optional rows={3} defaultValue={form.thankYouMessage || ''} />
    </Form>
  );
}
