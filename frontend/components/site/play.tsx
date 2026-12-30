'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Holds the animations inside until the scene is on screen, so nobody scrolls
 * past something that already happened. Without JavaScript they simply run.
 * `early` starts as soon as the first line shows, for scenes near the end of the page.
 */
export function Play({ children, className, early }: { children: ReactNode; className?: string; early?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = ref.current!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || scene.getBoundingClientRect().top < window.innerHeight * 0.8) return;
    scene.dataset.play = 'reset';
    void scene.offsetWidth; // lets the browser forget what has already run
    scene.dataset.play = 'wait';
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      delete scene.dataset.play;
      watcher.disconnect();
    }, { rootMargin: early ? '0px' : '0px 0px -28% 0px' });
    watcher.observe(scene);
    return () => {
      watcher.disconnect();
      delete scene.dataset.play;
    };
  }, [early]);

  return <div ref={ref} className={className}>{children}</div>;
}
