'use client';

import { Entry, EntryTitle } from '@/components/shell/entry';
import { Button } from '@/components/ui/button';
import { PRODUCT } from '@/lib/company';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <Entry><EntryTitle title="This page could not be shown">{PRODUCT} may be unreachable for a moment. Try again.</EntryTitle><Button onClick={reset}>Try again</Button></Entry>;
}
