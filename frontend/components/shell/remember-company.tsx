'use client';

import { useEffect } from 'react';
import { lastCompany } from '@/lib/session';

export function RememberCompany({ slug }: { slug: string }) {
  useEffect(() => lastCompany.set(slug), [slug]);
  return null;
}
