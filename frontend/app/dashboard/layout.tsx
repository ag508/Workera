import type { Metadata } from 'next';
import { TeamShell } from '@/components/shell/team-shell';

export const metadata: Metadata = { title: { default: 'Dashboard', template: '%s | Workera' } };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <TeamShell>{children}</TeamShell>;
}
