'use client';

import { useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './button';

const control =
  'w-full rounded-md bg-white px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)] placeholder:text-stone focus:shadow-[inset_0_0_0_2px_var(--color-forest)] focus:outline-none disabled:bg-mist disabled:text-slate';

export type Values = Record<string, string>;

/**
 * Collects its fields by name and hands them over as trimmed text. A thrown
 * error is shown above the button, next to where the person is looking.
 */
export function Form({ onSubmit, submit, children, className, aside, look }: {
  onSubmit: (values: Values, form: HTMLFormElement) => Promise<unknown>;
  submit?: string;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
  look?: 'primary' | 'danger';
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation(); // a dialog's form may sit inside another form's page
    const form = event.currentTarget;
    const values: Values = {};
    new FormData(form).forEach((value, key) => {
      if (typeof value === 'string') values[key] = key in values ? `${values[key]},${value}` : value.trim();
    });
    setBusy(true);
    setError('');
    try {
      await onSubmit(values, form);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handle} className={cn('grid gap-5', className)}>
      {children}
      {error && <Notice tone="bad">{error}</Notice>}
      {submit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" busy={busy} look={look}>{submit}</Button>
          {aside}
        </div>
      )}
    </form>
  );
}

export function Field({ label, hint, children, className, optional }: {
  label: string; hint?: ReactNode; optional?: boolean; className?: string;
  children: (props: { id: string; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
        {optional && <span className="font-normal text-slate"> (optional)</span>}
      </label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <p id={`${id}-hint`} className="text-xs text-slate">{hint}</p>}
    </div>
  );
}

interface Labelled { label: string; hint?: ReactNode; optional?: boolean; wide?: string }

export function Input({ label, hint, optional, wide, className, ...rest }: Labelled & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} optional={optional} className={wide}>
      {(props) => <input {...props} required={!optional} className={cn(control, 'h-10', className)} {...rest} />}
    </Field>
  );
}

export function Textarea({ label, hint, optional, wide, className, ...rest }: Labelled & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} hint={hint} optional={optional} className={wide}>
      {(props) => <textarea {...props} required={!optional} rows={5} className={cn(control, 'min-h-24 py-2.5 leading-relaxed', className)} {...rest} />}
    </Field>
  );
}

export type Option = { value: string; label: string } | string;
const options = (list: Option[]) =>
  list.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)).map((o) => <option key={o.value} value={o.value}>{o.label}</option>);

const arrow =
  "appearance-none bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2012%208%22%3E%3Cpath%20d=%22m1%201.5%205%205%205-5%22%20fill=%22none%22%20stroke=%22%23586169%22%20stroke-width=%221.6%22/%3E%3C/svg%3E')] bg-[length:12px] bg-[position:right_12px_center] bg-no-repeat pr-8";

export function Select({ label, hint, optional, wide, choices, placeholder, className, ...rest }: Labelled & { choices: Option[]; placeholder?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} hint={hint} optional={optional} className={wide}>
      {(props) => (
        <select {...props} required={!optional} className={cn(control, arrow, 'h-10', className)} {...rest}>
          {(placeholder !== undefined || optional) && <option value="">{placeholder || 'None'}</option>}
          {options(choices)}
        </select>
      )}
    </Field>
  );
}

/** A compact select for toolbars, where the label would only repeat the options. */
export function Filter({ label, value, onChange, choices, className }: { label: string; value: string; onChange: (value: string) => void; choices: Option[]; className?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cn(control, arrow, 'h-9 w-auto max-w-60 font-medium', className)}>
      {options(choices)}
    </select>
  );
}

export function Checkbox({ label, hint, className, ...rest }: { label: ReactNode; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cn('flex items-start gap-2.5 text-sm', className)}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-forest" {...rest} />
      <span>
        {label}
        {hint && <span className="block text-xs text-slate">{hint}</span>}
      </span>
    </label>
  );
}

export function SearchBox({ value, onSearch, placeholder, className }: { value: string; onSearch: (value: string) => void; placeholder: string; className?: string }) {
  return (
    <form
      role="search"
      className={cn('w-72 max-w-full', className)}
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(String(new FormData(e.currentTarget).get('q') || '').trim());
      }}
    >
      <input key={value} type="search" name="q" defaultValue={value} aria-label={placeholder} placeholder={placeholder} onBlur={(e) => e.target.value.trim() !== value && onSearch(e.target.value.trim())} className={cn(control, 'h-9')} />
    </form>
  );
}

const NOTICE = {
  info: 'bg-tint text-deep',
  warning: 'bg-amber-tint text-amber',
  bad: 'bg-red-tint text-red',
};
export function Notice({ tone = 'info', children, className }: { tone?: keyof typeof NOTICE; children: ReactNode; className?: string }) {
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={cn('rounded-md px-3.5 py-2.5 text-sm font-medium', NOTICE[tone], className)}>{children}</div>;
}
