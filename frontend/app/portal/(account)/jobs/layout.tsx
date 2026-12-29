import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Jobs for you' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
