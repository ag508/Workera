import type { Metadata } from 'next';
import { TeamShell } from '@/components/shell/team-shell';
import { PRODUCT } from '@/lib/company';

export const metadata: Metadata = { title: { default: 'Dashboard', template: `%s | ${PRODUCT}` } };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <TeamShell>{children}</TeamShell>;
}
