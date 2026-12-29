'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { toast } from 'sonner';

/**
 * For every button that changes something. Shows what happened and refreshes
 * whatever is on screen, so no page has to know which other data it affected.
 */
export function useAction<Input = void, Result = unknown>(
  work: (input: Input) => Promise<Result>,
  options: { done?: string | ((result: Result, input: Input) => string | undefined); then?: (result: Result, input: Input) => void; quiet?: boolean } = {},
) {
  const cache = useQueryClient();
  return useMutation<Result, Error, Input>({
    mutationFn: work,
    onSuccess: async (result, input) => {
      const message = typeof options.done === 'function' ? options.done(result, input) : options.done;
      if (message) toast.success(message);
      options.then?.(result, input);
      await cache.invalidateQueries();
    },
    onError: (error) => {
      if (!options.quiet) toast.error(error.message);
    },
  });
}

/** Filters and tabs live in the address, so Back and shared links work. */
export function useParam(name: string, fallback = '') {
  const params = useSearchParams();
  const path = usePathname();
  const value = params.get(name) ?? fallback;
  const set = useCallback(
    (next: string) => {
      const updated = new URLSearchParams(window.location.search);
      if (next && next !== fallback) updated.set(name, next);
      else updated.delete(name);
      if (name !== 'page') updated.delete('page');
      const search = updated.toString();
      // Not the router: it changes the address later, and a second filter changed meanwhile would undo the first.
      window.history.replaceState(null, '', search ? `${path}?${search}` : path);
    },
    [path, name, fallback],
  );
  return [value, set] as const;
}
