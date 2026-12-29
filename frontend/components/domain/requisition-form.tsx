'use client';

import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { Empty, Load } from '@/components/ui/display';
import { Form, Input, Notice, Select, Textarea } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import type { CostCenter, Department, JobGrade, Location, Requisition } from '@/lib/api/types';
import { orNull, people } from '@/lib/forms';
import { formatMoney, inDays, splitList, words } from '@/lib/format';
import { useCan, useMe } from '@/lib/session';

const TYPES: Record<string, string> = {
  NEW_HEADCOUNT: 'A new position',
  REPLACEMENT: 'Someone is leaving',
  POSITION_BASED: 'A planned, open position',
  NON_POSITION: 'Outside the position plan',
  EVERGREEN: 'Hired for all year',
  PIPELINE: 'Building a talent pool',
};
const option = (o: { id: string; name: string; code: string }) => ({ value: o.id, label: o.name });

export function RequisitionForm({ requisition: r, submit, onSave }: { requisition?: Requisition; submit: string; onSave: (body: object) => Promise<unknown> }) {
  const me = useMe().data;
  const can = useCan();
  const users = useQuery({ queryKey: ['users'], queryFn: team.users.list });
  const [departments, locations, grades, centers] = useQueries({
    queries: (['departments', 'locations', 'job-grades', 'cost-centers'] as const).map((kind) => ({ queryKey: ['organization', kind], queryFn: () => team.organization.list(kind) })),
  });
  const active = <R extends { id: string; isActive: boolean }>(list: unknown, current?: string) => ((list as R[]) || []).filter((x) => x.isActive || x.id === current);
  const gradeList = active<JobGrade>(grades.data, r?.jobGradeId);
  const centerList = active<CostCenter>(centers.data, r?.costCenterId);

  const [type, setType] = useState(r?.requisitionType || 'NEW_HEADCOUNT');
  const [gradeId, setGradeId] = useState(r?.jobGradeId || '');
  const [centerId, setCenterId] = useState(r?.costCenterId || '');
  const [headcount, setHeadcount] = useState(String(r?.headcount || 1));
  const [salary, setSalary] = useState({ min: String(r?.salaryMin ?? ''), max: String(r?.salaryMax ?? '') });
  const grade = gradeList.find((g) => g.id === gradeId);
  const center = centerList.find((c) => c.id === centerId);
  const cost = Number(headcount) * Number(salary.max);
  const free = center ? center.budgetAmount - center.usedAmount - center.reservedAmount : 0;

  const pending = [departments, locations, grades, centers, users].find((q) => !q.data);
  if (pending) return <Load query={pending as typeof departments} rows={6}>{() => null}</Load>;
  const missing = [[departments, 'a department'], [locations, 'a location'], [grades, 'a job grade'], [centers, 'a cost center']].filter(([q]) => !((q as typeof departments).data || []).some((x) => x.isActive)).map(([, name]) => name as string);
  if (missing.length) {
    return (
      <Empty title="Your organization is not set up yet" action={can.admin && <ButtonLink href="/dashboard/settings?tab=organization">Set up organization</ButtonLink>}>
        A requisition needs {missing.join(', ')}. {can.admin ? 'Add them once and everyone can choose from them.' : 'Ask an admin to add them under Settings.'}
      </Empty>
    );
  }

  return (
    <Form
      className="max-w-3xl gap-6"
      submit={submit}
      onSubmit={(v) =>
        onSave({
          jobTitle: v.jobTitle,
          requisitionType: type,
          priority: v.priority,
          departmentId: v.departmentId,
          locationId: v.locationId,
          jobGradeId: gradeId,
          costCenterId: centerId,
          hiringManagerId: v.hiringManagerId,
          recruiterId: orNull(v.recruiterId),
          employmentType: v.employmentType,
          workModel: v.workModel,
          headcount: Number(headcount),
          salaryMin: Number(salary.min),
          salaryMax: Number(salary.max),
          currency: grade?.currency || r?.currency || 'USD',
          targetStartDate: v.targetStartDate,
          jobDescription: orNull(v.jobDescription),
          skills: splitList(v.skills),
          justification: orNull(v.justification),
          replacementEmployeeName: type === 'REPLACEMENT' ? orNull(v.replacementEmployeeName) : null,
          internalNotes: orNull(v.internalNotes),
        })
      }
    >
      <h2 className="text-lg">The position</h2>
      <Input label="Job title" name="jobTitle" maxLength={200} defaultValue={r?.jobTitle} autoFocus={!r} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Select label="Why is it needed?" value={type} onChange={(e) => setType(e.target.value)} choices={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />
        <Input label="People to hire" type="number" min={1} max={100} value={headcount} onChange={(e) => setHeadcount(e.target.value)} />
        {type === 'REPLACEMENT' && <Input label="Who is leaving?" name="replacementEmployeeName" optional maxLength={200} defaultValue={r?.replacementEmployeeName || ''} />}
        <Select label="Department" name="departmentId" placeholder="Choose" defaultValue={r?.departmentId || ''} choices={active<Department>(departments.data, r?.departmentId).map(option)} />
        <Select label="Location" name="locationId" placeholder="Choose" defaultValue={r?.locationId || ''} choices={active<Location>(locations.data, r?.locationId).map(option)} />
        <Select label="Employment" name="employmentType" defaultValue={r?.employmentType || 'FULL_TIME'} choices={['FULL_TIME', 'PART_TIME', 'CONTRACT', 'TEMPORARY', 'INTERN', 'FREELANCE'].map((v) => ({ value: v, label: words(v) }))} />
        <Select label="Work model" name="workModel" defaultValue={r?.workModel || 'HYBRID'} choices={[{ value: 'ONSITE', label: 'On site' }, { value: 'HYBRID', label: 'Hybrid' }, { value: 'REMOTE', label: 'Remote' }]} />
        <Input label="Start date" name="targetStartDate" type="date" min={r ? undefined : inDays(15)} defaultValue={r?.targetStartDate?.slice(0, 10) || inDays(60)} hint="At least two weeks from now" />
        <Select label="Priority" name="priority" defaultValue={r?.priority || 'NORMAL'} choices={['LOW', 'NORMAL', 'HIGH', 'CRITICAL'].map((v) => ({ value: v, label: words(v) }))} />
      </div>

      <h2 className="mt-4 text-lg">The cost</h2>
      <div className="grid gap-6 sm:grid-cols-2">
        <Select
          label="Job grade"
          placeholder="Choose"
          value={gradeId}
          onChange={(e) => {
            setGradeId(e.target.value);
            const next = gradeList.find((g) => g.id === e.target.value);
            if (next) setSalary({ min: String(next.salaryMin), max: String(next.salaryMax) });
          }}
          choices={gradeList.map((g) => ({ value: g.id, label: `${g.name} (${g.code})` }))}
          hint={grade && `Usually ${formatMoney(grade.salaryMin, grade.currency)} to ${formatMoney(grade.salaryMax, grade.currency)}`}
        />
        <Select label="Cost center" placeholder="Choose" value={centerId} onChange={(e) => setCenterId(e.target.value)} choices={centerList.map(option)} hint={center && `${formatMoney(free, center.currency)} free of ${formatMoney(center.budgetAmount, center.currency)}`} />
        <Input label="Salary from" type="number" min={0} value={salary.min} onChange={(e) => setSalary({ ...salary, min: e.target.value })} />
        <Input label="Salary to" type="number" min={1} value={salary.max} onChange={(e) => setSalary({ ...salary, max: e.target.value })} />
      </div>
      {center && cost > 0 && (cost > free
        ? <Notice tone="warning">This needs {formatMoney(cost, center.currency)}, more than the cost center has free. It can be saved but not submitted.</Notice>
        : <Notice>Submitting reserves {formatMoney(cost, center.currency)} in this cost center.</Notice>)}

      <h2 className="mt-4 text-lg">The people and the reason</h2>
      <div className="grid gap-6 sm:grid-cols-2">
        <Select label="Hiring manager" name="hiringManagerId" defaultValue={r?.hiringManagerId || me?.id} choices={people(users.data)} />
        <Select label="Recruiter" name="recruiterId" optional placeholder="Not decided" defaultValue={r?.recruiterId || ''} choices={people(users.data?.filter((u) => u.role !== 'viewer'))} />
      </div>
      <Textarea label="Justification" name="justification" optional={type !== 'NEW_HEADCOUNT'} minLength={type === 'NEW_HEADCOUNT' ? 100 : undefined} rows={4} defaultValue={r?.justification || ''} hint={type === 'NEW_HEADCOUNT' ? 'Approvers decide on this. At least 100 characters for a new position.' : 'Approvers decide on this.'} />
      <Input label="Skills" name="skills" optional defaultValue={r?.skills?.join(', ')} hint="Separate with commas" />
      <Textarea label="Job description" name="jobDescription" optional rows={6} defaultValue={r?.jobDescription || ''} hint="Becomes the draft of the job once approved." />
      <Textarea label="Internal notes" name="internalNotes" optional maxLength={2000} rows={2} defaultValue={r?.internalNotes || ''} />
    </Form>
  );
}
