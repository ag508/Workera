'use client';

import { useMutation } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Entry, EntryTitle } from '@/components/shell/entry';
import { ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import { useSignedIn } from '@/lib/session';

const SETTINGS = '/dashboard/settings?tab=connections';

export default function GoogleReturnPage() {
  const signedIn = useSignedIn('team', '/login');
  return <Entry home="/dashboard">{signedIn && <Complete />}</Entry>;
}

function Complete() {
  const params = useSearchParams();
  const router = useRouter();
  const code = params.get('code');
  const state = params.get('state');
  const started = useRef(false); // the code works once, and React runs effects twice in development
  const { mutate, error } = useMutation({
    mutationFn: () => team.connections.completeGoogle(code!, state!),
    onSuccess: () => {
      toast.success('Google Calendar is connected');
      router.replace(SETTINGS);
    },
  });
  useEffect(() => {
    if (!code || !state || started.current) return;
    started.current = true;
    mutate();
  }, [code, state, mutate]);
  const problem = error?.message || ((!code || !state) && 'Google did not finish the sign-in. No access was given.');
  return problem ? <><EntryTitle title="Google Calendar is not connected" /><Notice tone="bad" className="mb-6">{problem}</Notice><ButtonLink href={SETTINGS}>Back to connections</ButtonLink></> : <EntryTitle title="Connecting Google Calendar">This takes a moment.</EntryTitle>;
}
