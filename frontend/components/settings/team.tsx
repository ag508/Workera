'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Load, Section, Status, Table } from '@/components/ui/display';
import { Checkbox, Form, Input, Select } from '@/components/ui/form';
import { Dialog } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { ApproverRole, Role, User } from '@/lib/api/types';
import { choices } from '@/lib/forms';
import { fullName } from '@/lib/format';
import { APPROVER, ROLE } from '@/lib/labels';
import { useAction } from '@/lib/query';
import { useCan } from '@/lib/session';

export function Team() {
  const can = useCan();
  const query = useQuery({ queryKey: ['users'], queryFn: team.users.list });
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<User>();
  const invite = useAction(team.users.invite, { done: 'Invitation sent', quiet: true, then: () => setInviting(false) });
  const update = useAction((body: Parameters<typeof team.users.update>[1]) => team.users.update(editing!.id, body), { done: 'Saved', quiet: true, then: () => setEditing(undefined) });
  return (
    <Section title="People with access" action={can.admin && <Button size="sm" onClick={() => setInviting(true)}>Invite someone</Button>}>
      <Load query={query}>
        {(users) => (
          <Table head={['Name', 'Role', 'Approves as', 'Access', ...(can.admin ? [{ label: 'Edit', hide: true }] : [])]}>
            {users.map((u) => (
              <tr key={u.id}>
                <td><span className="block font-semibold">{fullName(u)}</span><span className="block text-slate">{u.email}</span></td>
                <td>{ROLE[u.role].label}</td>
                <td>{u.approvalRoles?.map((r) => APPROVER[r]).join(', ')}</td>
                <td><Status tone={u.isActive ? 'active' : 'neutral'}>{u.isActive ? 'Active' : 'Blocked'}</Status></td>
                {can.admin && <td className="text-right"><Button size="sm" look="quiet" aria-label={`Edit ${fullName(u)}`} onClick={() => setEditing(u)}>Edit</Button></td>}
              </tr>
            ))}
          </Table>
        )}
      </Load>
      <Dialog open={inviting} onClose={() => setInviting(false)} title="Invite someone">
        <Form submit="Send invitation" onSubmit={(v) => invite.mutateAsync(v)}>
          <div className="grid gap-5 sm:grid-cols-2"><Input label="First name" name="firstName" autoFocus /><Input label="Last name" name="lastName" /></div>
          <Input label="Work email" name="email" type="email" hint="They get a link by email to choose a password. It works for 7 days; after that, a code from the sign-in page does the same." />
          <RoleField value="recruiter" />
        </Form>
      </Dialog>
      <Dialog open={!!editing} onClose={() => setEditing(undefined)} title={editing ? fullName(editing) : ''}>
        {editing && (
          <Form submit="Save" onSubmit={(v) => update.mutateAsync({ role: v.role as Role, isActive: !!v.isActive, approvalRoles: (Object.keys(APPROVER) as ApproverRole[]).filter((r) => v[r]) })}>
            <RoleField value={editing.role} />
            <fieldset className="grid gap-2"><legend className="mb-2 font-semibold">Approves requisitions as</legend>{(Object.keys(APPROVER) as ApproverRole[]).map((r) => <Checkbox key={r} name={r} label={APPROVER[r]} defaultChecked={editing.approvalRoles?.includes(r)} />)}</fieldset>
            <Checkbox name="isActive" label="Can sign in" defaultChecked={editing.isActive} />
          </Form>
        )}
      </Dialog>
    </Section>
  );
}

function RoleField({ value }: { value: Role }) {
  const [role, setRole] = useState(value);
  return <Select label="Role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} choices={choices(ROLE)} hint={ROLE[role].can} />;
}
