'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

const PEOPLE = [
  { name: 'Aiko Mori', role: 'Frontend engineer', skills: ['React', 'TypeScript', 'Accessibility'] },
  { name: 'Samuel Osei', role: 'Backend engineer', skills: ['Node.js', 'PostgreSQL', 'Payments'] },
  { name: 'Leila Haddad', role: 'Product designer', skills: ['Figma', 'React', 'User research'] },
  { name: 'Ines Duarte', role: 'Engineering lead', skills: ['Node.js', 'React', 'Hiring'] },
];
const NEEDS = [
  { text: 'A designer who knows React and does user research', words: ['React', 'User research'] },
  { text: 'Backend engineer with Node.js, PostgreSQL and payments', words: ['Node.js', 'PostgreSQL', 'Payments'] },
  { text: 'Someone with Node.js and React who has done hiring', words: ['Node.js', 'React', 'Hiring'] },
];

/** An example of "search by need": the same people, in the order that fits the sentence. */
export function Finder() {
  const [need, setNeed] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(new Map<string, number>());
  const { words } = NEEDS[need];
  const found = PEOPLE
    .map((p) => ({ ...p, matched: p.skills.filter((s) => words.includes(s)) }))
    .sort((a, b) => b.matched.length - a.matched.length);

  // The list really changes its order; each row then travels from where it was.
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const row of list.current!.children as HTMLCollectionOf<HTMLElement>) {
      const was = before.current.get(row.dataset.name!);
      const moved = was === undefined ? 0 : was - row.offsetTop;
      if (moved && !still) row.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,0,.1,1)' });
      before.current.set(row.dataset.name!, row.offsetTop);
    }
  }, [need]);

  return (
    <div className="grid items-start gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <h2 className="text-3xl font-extrabold tracking-[-0.02em]">Say who you need, in your own words</h2>
        <p className="mt-4 max-w-md text-lg text-slate">People who applied before stay searchable. Describe the person, and see who fits and which words matched. Try one:</p>
        <div role="group" aria-label="Example searches" className="mt-7 grid gap-2">
          {NEEDS.map((n, i) => (
            <button key={n.text} type="button" aria-pressed={i === need} onClick={() => setNeed(i)} className={cn('rounded-md px-4 py-3.5 text-left text-base font-medium transition-colors', i === need ? 'bg-forest text-white' : 'bg-mist hover:bg-tint')}>
              {n.text}
            </button>
          ))}
        </div>
      </div>
      <div>
        <ul ref={list} aria-label="Example results" className="relative divide-y divide-line border-y border-line">
          {found.map((p) => (
            <li key={p.name} data-name={p.name} className="grid gap-x-4 gap-y-2.5 bg-white py-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <span><span className="block text-base font-semibold">{p.name}</span><span className="text-slate">{p.role}</span></span>
              <span className="flex flex-wrap gap-1.5">
                {p.skills.map((s) => <span key={s} className={cn('rounded-sm px-2 py-0.5 text-xs font-medium transition-colors duration-500', p.matched.includes(s) ? 'bg-mint text-deep' : 'bg-mist text-slate')}>{s}</span>)}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-slate">Example people. Matched words are green.</p>
        <p className="mt-8 max-w-xl text-base text-slate">The search reads skills, profiles and the full text of every resume. Connect an AI key and it also understands meaning, so “has led a team” finds a former team lead. Without one, it compares words and says so.</p>
      </div>
    </div>
  );
}
