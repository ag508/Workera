'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Form, Input, Select, Textarea } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import type { EmploymentType, Job, JobFields } from '@/lib/api/types';
import { choices, orNull, toNumber } from '@/lib/forms';
import { splitList } from '@/lib/format';
import { EMPLOYMENT, WORK_MODEL } from '@/lib/labels';
import { useAction } from '@/lib/query';

export function JobForm({ job, submit, onSave }: { job?: Job; submit: string; onSave: (fields: JobFields) => Promise<unknown> }) {
  const [description, setDescription] = useState(job?.description || '');
  const ai = useQuery({ queryKey: ['ai'], queryFn: team.ai.status, staleTime: Infinity });
  const write = useAction((body: object) => team.ai.describeJob(body));

  async function draft(form: HTMLFormElement) {
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (!v.title.trim()) return toast.error('Enter a title first.');
    const result = await write.mutateAsync({ jobTitle: v.title.trim(), location: v.location || undefined, skills: splitList(v.skills), requirements: splitList(v.requirements?.replace(/,/g, ';')) }).catch(() => undefined);
    if (result) setDescription(result.jobDescription);
  }

  const workModel = job?.workModel?.toLowerCase() || '';
  return (
    <Form
      className="max-w-3xl gap-6"
      submit={submit}
      onSubmit={(v) =>
        onSave({
          title: v.title,
          description,
          department: orNull(v.department),
          location: orNull(v.location),
          workModel: orNull(v.workModel),
          employmentType: v.employmentType as EmploymentType,
          salaryMin: toNumber(v.salaryMin),
          salaryMax: toNumber(v.salaryMax),
          currency: v.currency.toUpperCase(),
          experienceMinYears: toNumber(v.experienceMinYears),
          experienceMaxYears: toNumber(v.experienceMaxYears),
          skills: splitList(v.skills),
          requirements: v.requirements.split('\n').map((r) => r.trim()).filter(Boolean),
        })
      }
    >
      <Input label="Job title" name="title" maxLength={200} defaultValue={job?.title} autoFocus={!job} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Input label="Department" name="department" optional defaultValue={job?.department || ''} />
        <Input label="Location" name="location" optional defaultValue={job?.location || ''} />
        <Select label="Work model" name="workModel" optional placeholder="Not stated" defaultValue={workModel} choices={workModel && !(workModel in WORK_MODEL) ? [workModel, ...choices(WORK_MODEL)] : choices(WORK_MODEL)} />
        <Select label="Employment" name="employmentType" defaultValue={job?.employmentType || 'full_time'} choices={choices(EMPLOYMENT)} />
      </div>
      <div className="grid gap-6 sm:grid-cols-[1fr_1fr_7rem]">
        <Input label="Salary from" name="salaryMin" type="number" min={0} optional defaultValue={job?.salaryMin ?? ''} />
        <Input label="Salary to" name="salaryMax" type="number" min={0} optional defaultValue={job?.salaryMax ?? ''} />
        <Input label="Currency" name="currency" pattern="[A-Za-z]{3}" maxLength={3} defaultValue={job?.currency || 'USD'} />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <Input label="Years of experience, at least" name="experienceMinYears" type="number" min={0} max={50} optional defaultValue={job?.experienceMinYears ?? ''} />
        <Input label="At most" name="experienceMaxYears" type="number" min={0} max={50} optional defaultValue={job?.experienceMaxYears ?? ''} />
      </div>
      <Input label="Skills" name="skills" optional hint="Separate with commas. Applicants are matched against these." defaultValue={job?.skills?.join(', ')} />
      <Textarea label="Requirements" name="requirements" optional hint="One per line" rows={4} defaultValue={job?.requirements?.join('\n')} />
      <div className="grid gap-2">
        <Textarea label="Description" name="description" rows={14} value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3">
          <Button look="secondary" size="sm" busy={write.isPending} onClick={(e) => draft(e.currentTarget.form!)}>{ai.data?.enabled ? 'Write a draft with AI' : 'Fill in a template'}</Button>
          <span className="text-xs text-slate">Uses the title, skills and requirements above and replaces the text.</span>
        </div>
      </div>
    </Form>
  );
}
