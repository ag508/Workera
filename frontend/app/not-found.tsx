import type { Metadata } from 'next';
import { Entry, EntryTitle } from '@/components/shell/entry';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return <Entry><EntryTitle title="This page does not exist">The link may be old, or the job may be closed.</EntryTitle><ButtonLink href="/">Go to the start page</ButtonLink></Entry>;
}
