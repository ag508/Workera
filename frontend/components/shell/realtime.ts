'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { API_URL, session } from '@/lib/api/client';

/** Refreshes what is on screen when a colleague or candidate changes something. */
export function useRealtime(enabled: boolean) {
  const cache = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const socket = io(API_URL, { auth: { token: session.token('team') }, transports: ['websocket'] });
    let timer: ReturnType<typeof setTimeout> | undefined;
    socket.on('event', () => {
      clearTimeout(timer);
      timer = setTimeout(() => cache.invalidateQueries(), 400);
    });
    return () => {
      clearTimeout(timer);
      socket.disconnect();
    };
  }, [enabled, cache]);
}
