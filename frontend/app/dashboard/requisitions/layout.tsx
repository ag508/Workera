import type { Metadata } from 'next';
import { PRODUCT } from '@/lib/company';

export const metadata: Metadata = { title: { default: 'Requisitions', template: `%s | ${PRODUCT}` } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
