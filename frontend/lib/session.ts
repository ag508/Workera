'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';
import { SESSION_ENDED, session, type Audience } from './api/client';
import { portal } from './api/portal';
import { team } from './api/team';

const nothing = () => () => undefined;
/** False on the server and during the first render, so both agree. */
export const useMounted = () => useSyncExternalStore(nothing, () => true, () => false);

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: team.account.me, staleTime: 60_000 });
export const useCandidate = (enabled = true) =>
  useQuery({ queryKey: ['candidate'], queryFn: portal.account.me, staleTime: 60_000, enabled });

/** What the signed-in teammate may do. The server enforces the same rules. */
export function useCan() {
  const role = useMe().data?.role;
  return { write: !!role && role !== 'viewer', admin: role === 'admin' };
}

/** Only addresses inside the app: `//evil.example` would leave it. */
export const safeNext = (next: string | null, fallback: string) =>
  next && /^\/(?![/\\])/.test(next) ? next : fallback;

/** Sends people without a session to the sign-in page, and back afterwards. */
export function useSignedIn(audience: Audience, signIn: string) {
  const mounted = useMounted();
  const router = useRouter();
  const path = usePathname();
  const cache = useQueryClient();
  const signedIn = mounted && !!session.token(audience);

  useEffect(() => {
    const leave = () => {
      cache.clear();
      const here = window.location.pathname + window.location.search;
      router.replace(`${signIn}${signIn.includes('?') ? '&' : '?'}next=${encodeURIComponent(here)}`);
    };
    if (mounted && !session.token(audience)) leave();
    const ended = (event: Event) => (event as CustomEvent).detail === audience && leave();
    window.addEventListener(SESSION_ENDED, ended);
    return () => window.removeEventListener(SESSION_ENDED, ended);
  }, [mounted, audience, signIn, router, cache, path]);

  return signedIn;
}

export function useSignOut(audience: Audience, to: string) {
  const cache = useQueryClient();
  return () => {
    session.end(audience);
    cache.clear();
    window.location.assign(to);
  };
}

/** The careers site a candidate last visited; accounts belong to one company. */
const COMPANY = 'workeon.company';
export const lastCompany = {
  get: () => (typeof window === 'undefined' ? null : localStorage.getItem(COMPANY)),
  set: (slug: string) => localStorage.setItem(COMPANY, slug),
};
