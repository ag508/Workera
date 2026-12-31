import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Create a company account', description: 'Create your company, invite your team and publish your first job.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
