'use client';

import { AuditLog } from '@/components/settings/audit';
import { CompanySettings } from '@/components/settings/company';
import { Connections } from '@/components/settings/connections';
import { JobBoards } from '@/components/settings/job-boards';
import { Organization } from '@/components/settings/organization';
import { Profile } from '@/components/settings/profile';
import { StandardForm } from '@/components/settings/standard-form';
import { Team } from '@/components/settings/team';
import { PageHeader, Tabs } from '@/components/ui/display';
import { useParam } from '@/lib/query';
import { useCan } from '@/lib/session';

const TABS = {
  profile: { label: 'Your profile', view: Profile, for: 'all' },
  team: { label: 'Team', view: Team, for: 'all' },
  company: { label: 'Careers page', view: CompanySettings, for: 'admin' },
  form: { label: 'Application form', view: StandardForm, for: 'write' },
  organization: { label: 'Organization', view: Organization, for: 'all' },
  boards: { label: 'Job boards', view: JobBoards, for: 'admin' },
  connections: { label: 'Connections', view: Connections, for: 'admin' },
  audit: { label: 'Privacy and audit', view: AuditLog, for: 'admin' },
} as const;

export default function SettingsPage() {
  const can = useCan();
  const [tab, setTab] = useParam('tab', 'profile');
  const allowed = Object.entries(TABS).filter(([, t]) => t.for === 'all' || (t.for === 'admin' ? can.admin : can.write));
  const [value, { view: View }] = allowed.find(([key]) => key === tab) || allowed[0];
  return (
    <>
      <PageHeader title="Settings" />
      <Tabs value={value} onChange={setTab} items={allowed.map(([key, t]) => ({ value: key, label: t.label }))} />
      <View />
    </>
  );
}
