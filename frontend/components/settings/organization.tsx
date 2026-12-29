'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Load, Section, Status, Table } from '@/components/ui/display';
import { Checkbox, Form, Input, Select, type Values } from '@/components/ui/form';
import { Confirm, Dialog } from '@/components/ui/overlay';
import { team, type OrganizationKind } from '@/lib/api/team';
import type { ApprovalRule, BusinessUnit, CostCenter, Department, JobGrade, Location, NamedRecord, User } from '@/lib/api/types';
import { choices, orNull, people } from '@/lib/forms';
import { formatMoney } from '@/lib/format';
import { APPROVER } from '@/lib/labels';
import { useAction } from '@/lib/query';
import { useCan } from '@/lib/session';

interface Context { users: User[]; units: BusinessUnit[]; departments: Department[]; centers: CostCenter[] }
interface Kind {
  kind: OrganizationKind;
  title: string;
  one: string;
  note: string;
  about: (record: never, context: Context) => string;
  fields: (record: never, context: Context) => React.ReactNode;
  body: (values: Values) => object;
}

const more = { gt: 'more than', gte: 'at least', lt: 'less than', lte: 'at most', eq: 'exactly' } as Record<string, string>;
const COMPARE = choices(more);
const TYPE_LABEL = { NEW_HEADCOUNT: 'New position', REPLACEMENT: 'Replacement', POSITION_BASED: 'Planned position', NON_POSITION: 'Outside the plan', EVERGREEN: 'All year', PIPELINE: 'Talent pool' };

function ruleText(r: ApprovalRule, { departments, centers }: Context) {
  const c = (r.conditions || {}) as Record<string, never>;
  const named = (ids: string[] = [], list: NamedRecord[]) => ids.map((id) => list.find((x) => x.id === id)?.name).filter(Boolean).join(', ');
  switch (r.conditionType) {
    case 'ALL': return 'every requisition';
    case 'REQUISITION_TYPE': return `kind is ${((c.requisitionTypes || []) as string[]).map((t) => TYPE_LABEL[t as keyof typeof TYPE_LABEL]?.toLowerCase()).join(' or ')}`;
    case 'SALARY_THRESHOLD': return `salary is ${more[c.salaryOperator]} ${c.salaryCompareToGrade ? `${Math.round(100 * (c.salaryGradeMultiplier ?? 1))}% of the grade's maximum` : Number(c.salaryValue).toLocaleString('en-US')}`;
    case 'GRADE_LEVEL': return `grade level is ${more[c.gradeLevelOperator]} ${c.gradeLevel}`;
    case 'HEADCOUNT': return `people to hire are ${more[c.headcountOperator]} ${c.headcountValue}`;
    case 'DEPARTMENT': return `department is ${named(c.departmentIds, departments)}`;
    default: return `cost center is ${named(c.costCenterIds, centers)}`;
  }
}

function RuleFields({ rule, context }: { rule?: ApprovalRule; context: Context }) {
  const c = (rule?.conditions || {}) as Record<string, never>;
  const [when, setWhen] = useState(rule?.conditionType || 'ALL');
  const [toGrade, setToGrade] = useState(!!c.salaryCompareToGrade);
  const pick = (name: string, options: { value: string; label: string }[], current: string[] = []) => <fieldset className="grid gap-2">{options.map((o) => <Checkbox key={o.value} name={name} value={o.value} label={o.label} defaultChecked={current.includes(o.value)} />)}</fieldset>;
  const compare = (name: string, value?: string) => <Select label="Is" name={name} defaultValue={value || 'gt'} choices={COMPARE} />;
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Select label="Who approves" name="approverRole" defaultValue={rule?.approverRole || 'HRBP'} choices={choices(APPROVER)} hint="Set under Team who has this role." />
        <Input label="Step" name="approvalLevel" type="number" min={1} max={10} defaultValue={rule?.approvalLevel || 1} hint="Lower steps decide first." />
      </div>
      <Select label="Applies when" name="conditionType" value={when} onChange={(e) => setWhen(e.target.value)} choices={[{ value: 'ALL', label: 'Always' }, { value: 'REQUISITION_TYPE', label: 'The kind is' }, { value: 'SALARY_THRESHOLD', label: 'The salary is' }, { value: 'GRADE_LEVEL', label: 'The grade level is' }, { value: 'HEADCOUNT', label: 'The number of people is' }, { value: 'DEPARTMENT', label: 'The department is' }, { value: 'COST_CENTER', label: 'The cost center is' }]} />
      {when === 'REQUISITION_TYPE' && pick('requisitionTypes', choices(TYPE_LABEL), c.requisitionTypes)}
      {when === 'DEPARTMENT' && pick('departmentIds', context.departments.map((d) => ({ value: d.id, label: d.name })), c.departmentIds)}
      {when === 'COST_CENTER' && pick('costCenterIds', context.centers.map((d) => ({ value: d.id, label: d.name })), c.costCenterIds)}
      {when === 'GRADE_LEVEL' && <div className="grid grid-cols-2 gap-5">{compare('gradeLevelOperator', c.gradeLevelOperator)}<Input label="Level" name="gradeLevel" type="number" min={1} max={50} defaultValue={c.gradeLevel} /></div>}
      {when === 'HEADCOUNT' && <div className="grid grid-cols-2 gap-5">{compare('headcountOperator', c.headcountOperator)}<Input label="People" name="headcountValue" type="number" min={1} max={100} defaultValue={c.headcountValue} /></div>}
      {when === 'SALARY_THRESHOLD' && (
        <>
          <Checkbox name="salaryCompareToGrade" label="Compare with the grade's maximum" checked={toGrade} onChange={(e) => setToGrade(e.target.checked)} />
          <div className="grid grid-cols-2 gap-5">{compare('salaryOperator', c.salaryOperator)}{toGrade ? <Input label="Percent of maximum" name="percent" type="number" min={1} max={500} defaultValue={Math.round(100 * (c.salaryGradeMultiplier ?? 1))} /> : <Input label="Amount" name="salaryValue" type="number" min={1} defaultValue={c.salaryValue} />}</div>
        </>
      )}
    </>
  );
}

const list = (v?: string) => (v ? v.split(',') : []);
const number = (v?: string) => (v ? Number(v) : undefined);

const KINDS: Kind[] = [
  {
    kind: 'departments', title: 'Departments', one: 'department', note: 'The head approves as department head.',
    about: (d: Department, { users }) => { const head = users.find((u) => u.id === d.headUserId); return head ? `Led by ${head.firstName} ${head.lastName}` : 'No head set'; },
    fields: (d: Department, { units, users }) => <><Select label="Business unit" name="businessUnitId" defaultValue={d?.businessUnitId || units[0]?.id} choices={units.map((u) => ({ value: u.id, label: u.name }))} /><Select label="Head" name="headUserId" optional placeholder="Nobody yet" defaultValue={d?.headUserId || ''} choices={people(users)} /></>,
    body: (v) => ({ businessUnitId: v.businessUnitId, headUserId: orNull(v.headUserId) }),
  },
  {
    kind: 'locations', title: 'Locations', one: 'location', note: 'Where people work.',
    about: (l: Location) => [l.city, l.country].filter(Boolean).join(', '),
    fields: (l: Location) => <div className="grid gap-5 sm:grid-cols-2"><Input label="City" name="city" optional defaultValue={l?.city || ''} /><Input label="Country" name="country" optional defaultValue={l?.country || ''} /></div>,
    body: (v) => ({ city: orNull(v.city), country: orNull(v.country) }),
  },
  {
    kind: 'job-grades', title: 'Job grades', one: 'job grade', note: 'Each has a level and a usual salary range.',
    about: (g: JobGrade) => `Level ${g.level}, ${formatMoney(g.salaryMin, g.currency)} to ${formatMoney(g.salaryMax, g.currency)}`,
    fields: (g: JobGrade) => <div className="grid gap-5 sm:grid-cols-2"><Input label="Level" name="level" type="number" min={1} max={50} defaultValue={g?.level} /><Input label="Currency" name="currency" pattern="[A-Z]{3}" defaultValue={g?.currency || 'USD'} /><Input label="Salary from" name="salaryMin" type="number" min={0} defaultValue={g?.salaryMin} /><Input label="Salary to" name="salaryMax" type="number" min={0} defaultValue={g?.salaryMax} /></div>,
    body: (v) => ({ level: Number(v.level), currency: v.currency, salaryMin: Number(v.salaryMin), salaryMax: Number(v.salaryMax) }),
  },
  {
    kind: 'cost-centers', title: 'Cost centers', one: 'cost center', note: 'Requisitions reserve money from these.',
    about: (c: CostCenter) => `${formatMoney(c.budgetAmount, c.currency)} for ${c.fiscalYear}`,
    fields: (c: CostCenter) => <div className="grid gap-5 sm:grid-cols-3"><Input label="Budget" name="budgetAmount" type="number" min={0} defaultValue={c?.budgetAmount} /><Input label="Currency" name="currency" pattern="[A-Z]{3}" defaultValue={c?.currency || 'USD'} /><Input label="Year" name="fiscalYear" type="number" min={2000} max={2100} defaultValue={c?.fiscalYear || new Date().getFullYear()} /></div>,
    body: (v) => ({ budgetAmount: Number(v.budgetAmount), currency: v.currency, fiscalYear: Number(v.fiscalYear) }),
  },
  {
    kind: 'approval-rules', title: 'Approval rules', one: 'approval rule', note: 'Decide who has to agree before hiring starts.',
    about: (r: ApprovalRule, context) => `Step ${r.approvalLevel}: ${APPROVER[r.approverRole]}, when ${ruleText(r, context)}`.replace('when every requisition', 'for every requisition'),
    fields: (r: ApprovalRule, context) => <RuleFields rule={r} context={context} />,
    body: (v) => ({
      conditionType: v.conditionType, approverRole: v.approverRole, approvalLevel: Number(v.approvalLevel),
      conditions: {
        ALL: {},
        REQUISITION_TYPE: { requisitionTypes: list(v.requisitionTypes) },
        SALARY_THRESHOLD: v.salaryCompareToGrade ? { salaryOperator: v.salaryOperator, salaryCompareToGrade: true, salaryGradeMultiplier: Number(v.percent) / 100 } : { salaryOperator: v.salaryOperator, salaryValue: number(v.salaryValue) },
        GRADE_LEVEL: { gradeLevelOperator: v.gradeLevelOperator, gradeLevel: number(v.gradeLevel) },
        HEADCOUNT: { headcountOperator: v.headcountOperator, headcountValue: number(v.headcountValue) },
        DEPARTMENT: { departmentIds: list(v.departmentIds) },
        COST_CENTER: { costCenterIds: list(v.costCenterIds) },
      }[v.conditionType],
    }),
  },
  {
    kind: 'business-units', title: 'Business units', one: 'business unit', note: 'Group departments. Each can have its own HR partner.',
    about: (b: BusinessUnit, { users }) => { const hr = users.find((u) => u.id === b.hrbpUserId); return hr ? `HR partner: ${hr.firstName} ${hr.lastName}` : 'No HR partner set'; },
    fields: (b: BusinessUnit, { users }) => <Select label="HR partner" name="hrbpUserId" optional placeholder="Anyone who approves as HR partner" defaultValue={b?.hrbpUserId || ''} choices={people(users)} />,
    body: (v) => ({ hrbpUserId: orNull(v.hrbpUserId) }),
  },
];

const useKind = <R extends NamedRecord>(kind: OrganizationKind) => useQuery({ queryKey: ['organization', kind], queryFn: () => team.organization.list<R>(kind) });

export function Organization() {
  const users = useQuery({ queryKey: ['users'], queryFn: team.users.list });
  const units = useKind<BusinessUnit>('business-units');
  const departments = useKind<Department>('departments');
  const centers = useKind<CostCenter>('cost-centers');
  const context: Context = { users: users.data || [], units: units.data || [], departments: departments.data || [], centers: centers.data || [] };
  return <div className="grid gap-12">{KINDS.map((k) => <KindSection key={k.kind} of={k} context={context} />)}</div>;
}

function KindSection({ of: k, context }: { of: Kind; context: Context }) {
  const can = useCan();
  const query = useKind<NamedRecord>(k.kind);
  const [editing, setEditing] = useState<NamedRecord | 'new'>();
  const record = editing === 'new' ? undefined : editing;
  const save = useAction((body: object) => (record ? team.organization.update(k.kind, record.id, body) : team.organization.create(k.kind, body)), { done: 'Saved', quiet: true, then: () => setEditing(undefined) });
  const remove = useAction((id: string) => team.organization.remove(k.kind, id), { done: 'Removed' });
  return (
    <Section title={k.title} note={k.note} action={can.admin && <Button size="sm" look="secondary" onClick={() => setEditing('new')}>Add {k.one}</Button>}>
      <Load query={query} rows={2} empty={(d) => !d.length && <p className="text-slate">None yet.</p>}>
        {(records) => (
          <Table head={['Name', 'Code', 'Details', ...(can.admin ? [{ label: 'Actions', hide: true }] : [])]}>
            {records.map((r) => (
              <tr key={r.id}>
                <td className="font-semibold">{r.name} {!r.isActive && <Status>Not in use</Status>}</td>
                <td className="text-slate">{r.code}</td>
                <td>{k.about(r as never, context)}</td>
                {can.admin && (
                  <td className="text-right whitespace-nowrap">
                    <Button size="sm" look="quiet" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>Edit</Button>
                    <Confirm title={`Remove ${r.name}?`} body="If requisitions already use it, turn off its use under Edit instead." confirm="Remove" onConfirm={() => remove.mutateAsync(r.id)} trigger={(open) => <Button size="sm" look="quiet" className="text-red hover:bg-red-tint" aria-label={`Remove ${r.name}`} onClick={open}>Remove</Button>} />
                  </td>
                )}
              </tr>
            ))}
          </Table>
        )}
      </Load>
      <Dialog open={!!editing} onClose={() => setEditing(undefined)} title={record ? `Edit ${record.name}` : `Add ${k.one}`}>
        <Form submit="Save" onSubmit={(v) => save.mutateAsync({ code: v.code, name: v.name, isActive: !!v.isActive, ...k.body(v) })}>
          <div className="grid gap-5 sm:grid-cols-[1fr_9rem]"><Input label="Name" name="name" maxLength={100} defaultValue={record?.name} autoFocus /><Input label="Code" name="code" maxLength={20} defaultValue={record?.code} /></div>
          {k.fields(record as never, context)}
          <Checkbox name="isActive" label="In use" defaultChecked={record?.isActive ?? true} />
        </Form>
      </Dialog>
    </Section>
  );
}
