'use client';

import { useMutation } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Entry, EntryTitle } from '@/components/shell/entry';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { site } from '@/lib/api/portal';

export default function UnsubscribePage() {
  return <Entry><Unsubscribe /></Entry>;
}

/** Asks first: mail scanners open every link, and would unsubscribe people by themselves. */
function Unsubscribe() {
  const token = useSearchParams().get('token') || '';
  const stop = useMutation({ mutationFn: () => site.unsubscribe(token) });
  if (stop.isSuccess) return <EntryTitle title="You are unsubscribed">You will get no more campaign emails from this company. Messages about your own applications still reach you.</EntryTitle>;
  return (
    <>
      <EntryTitle title="Stop these emails?">You will get no more campaign emails from this company. Messages about your own applications still reach you.</EntryTitle>
      {(stop.isError || !token) && <Notice tone="bad" className="mb-5">{stop.error?.message || 'This link is incomplete. Open it from the email again.'}</Notice>}
      <Button busy={stop.isPending} disabled={!token} onClick={() => stop.mutate()}>Unsubscribe</Button>
    </>
  );
}
