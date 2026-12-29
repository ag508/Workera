import type { Metadata } from 'next';

export const metadata: Metadata = { title: { default: 'Requisitions', template: '%s | Workera' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
