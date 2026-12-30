'use client';

import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { session } from '@/lib/api/client';
import { portal } from '@/lib/api/portal';
import { useAction } from '@/lib/query';
import { useCandidate, useMounted } from '@/lib/session';

/** Only for candidates who are signed in with this company. */
export function SaveJob({ jobId, tenantId }: { jobId: string; tenantId: string }) {
  const signedIn = useMounted() && !!session.token('candidate');
  const account = useCandidate(signedIn);
  const here = account.data?.tenantId === tenantId;
  const saved = useQuery({ queryKey: ['saved'], queryFn: portal.saved.list, enabled: here });
  const isSaved = !!saved.data?.savedJobs.some((j) => j.id === jobId);
  const toggle = useAction(() => (isSaved ? portal.saved.remove(jobId) : portal.saved.add(jobId)), { done: () => (isSaved ? 'Removed from saved jobs' : 'Job saved') });
  if (!here || !saved.data) return null;
  return <Button size="lg" look="secondary" busy={toggle.isPending} icon={<Bookmark className={isSaved ? 'fill-green text-green' : ''} />} onClick={() => toggle.mutate()}>{isSaved ? 'Saved' : 'Save'}</Button>;
}
