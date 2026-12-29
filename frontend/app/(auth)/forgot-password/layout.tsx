import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Set a password' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
