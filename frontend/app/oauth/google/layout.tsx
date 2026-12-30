import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Connect Google Calendar' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
