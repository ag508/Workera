'use client';

import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { Checkbox, Form, Input, Select, Textarea } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import type { ApplicationStatus, Campaign, CampaignFields, Criteria } from '@/lib/api/types';
import { fullName, plural, splitList } from '@/lib/format';
import { APPLICATION_LABEL } from '@/lib/labels';

export function CampaignForm({ campaign, submit, onSave }: { campaign?: Campaign; submit: string; onSave: (fields: CampaignFields) => Promise<unknown> }) {
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list });
  const before = campaign?.recipientCriteria;
  const [skills, setSkills] = useState(before?.skills?.join(', ') || '');
  const [location, setLocation] = useState(before?.location || '');
  const [jobId, setJobId] = useState(before?.jobIds?.[0] || '');
  const [stages, setStages] = useState<ApplicationStatus[]>(before?.applicationStatus || []);
  const criteria: Criteria = {
    ...(before?.candidateIds && { candidateIds: before.candidateIds }),
    ...(splitList(skills).length && { skills: splitList(skills) }),
    ...(location.trim() && { location: location.trim() }),
    ...(jobId && { jobIds: [jobId] }),
    ...(stages.length && { applicationStatus: stages }),
  };
  const wanted = useDeferredValue(JSON.stringify(criteria));
  const audience = useQuery({ queryKey: ['audience', wanted], queryFn: () => team.campaigns.audience(JSON.parse(wanted)), placeholderData: (old) => old });

  return (
    <Form className="max-w-3xl gap-6" submit={submit} onSubmit={(v) => onSave({ name: v.name, subject: v.subject, textContent: v.textContent, recipientCriteria: criteria })}>
      <Input label="Name" name="name" maxLength={200} defaultValue={campaign?.name} hint="Only your team sees this." />
      <h2 className="mt-2 text-lg">Who gets it</h2>
      <div className="grid gap-6 sm:grid-cols-2">
        <Input label="Skills" optional value={skills} onChange={(e) => setSkills(e.target.value)} hint="Has any of these. Separate with commas." />
        <Input label="Location" optional value={location} onChange={(e) => setLocation(e.target.value)} />
        <Select label="Applied for" optional placeholder="Any job, or none" value={jobId} onChange={(e) => setJobId(e.target.value)} choices={(jobs.data || []).map((j) => ({ value: j.id, label: j.title }))} />
      </div>
      <fieldset>
        <legend className="mb-2 font-semibold">Stage <span className="font-normal text-slate">(optional)</span></legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {(Object.keys(APPLICATION_LABEL) as ApplicationStatus[]).map((s) => <Checkbox key={s} label={APPLICATION_LABEL[s]} checked={stages.includes(s)} onChange={(e) => setStages(e.target.checked ? [...stages, s] : stages.filter((x) => x !== s))} />)}
        </div>
      </fieldset>
      <p role="status" className="rounded-md bg-mist px-4 py-3">
        {audience.data ? <><span className="font-semibold">{plural(audience.data.total, 'person', 'people')}</span>{audience.data.total > 0 && <span className="text-slate">, such as {audience.data.sample.slice(0, 3).map(fullName).join(', ')}</span>}. People who unsubscribed are never included.</> : audience.isError ? audience.error.message : 'Counting'}
      </p>
      <h2 className="mt-2 text-lg">What it says</h2>
      <Input label="Subject" name="subject" maxLength={200} defaultValue={campaign?.subject} />
      <Textarea label="Message" name="textContent" rows={12} maxLength={20000} defaultValue={campaign?.textContent || 'Hi {{firstName}},\n\n\n\nBest regards,\n{{companyName}}'} hint="{{firstName}}, {{lastName}} and {{companyName}} are filled in for each person. An unsubscribe link is added at the end." />
    </Form>
  );
}
