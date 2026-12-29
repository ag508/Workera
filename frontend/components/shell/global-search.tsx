'use client';

import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { team } from '@/lib/api/team';
import { fullName } from '@/lib/format';

export function GlobalSearch() {
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 200);
    return () => clearTimeout(timer);
  }, [text]);

  const { data, isFetching } = useQuery({
    queryKey: ['search', term],
    queryFn: () => team.search.everything(term),
    enabled: term.length > 1,
  });

  const groups = data
    ? [
        { name: 'Candidates', items: data.candidates.map((c) => ({ href: `/dashboard/candidates/${c.id}`, title: fullName(c), sub: c.email })) },
        { name: 'Jobs', items: data.jobs.map((j) => ({ href: `/dashboard/jobs/${j.id}`, title: j.title, sub: j.location || '' })) },
        { name: 'Requisitions', items: data.requisitions.map((r) => ({ href: `/dashboard/requisitions/${r.id}`, title: r.jobTitle, sub: r.requisitionNumber })) },
      ].filter((g) => g.items.length)
    : [];
  const close = () => {
    setOpen(false);
    setText('');
  };

  return (
    <div
      ref={box}
      className="relative w-full max-w-md"
      onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (groups[0] && term === text.trim()) {
            router.push(groups[0].items[0].href);
            close();
          }
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" aria-hidden />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          aria-label="Search people, jobs and requisitions"
          placeholder="Search people, jobs and requisitions"
          className="h-10 w-full rounded-md bg-white pr-3 pl-9 placeholder:text-slate"
        />
      </form>
      {open && term.length > 1 && (
        <div className="absolute z-40 mt-2 max-h-[70dvh] w-full min-w-72 overflow-y-auto rounded-md bg-white p-2 shadow-float">
          {groups.map((group) => (
            <div key={group.name} className="mb-1">
              <p className="px-2.5 pt-1.5 pb-1 text-xs font-semibold text-slate">{group.name}</p>
              {group.items.map((item) => (
                <Link key={item.href} href={item.href} onClick={close} className="block rounded-sm px-2.5 py-1.5 hover:bg-mist focus:bg-mist">
                  <span className="block font-semibold">{item.title}</span>
                  <span className="block truncate text-xs text-slate">{item.sub}</span>
                </Link>
              ))}
            </div>
          ))}
          {!groups.length && <p className="px-2.5 py-2 text-slate">{isFetching ? 'Searching' : `Nothing matches "${term}"`}</p>}
        </div>
      )}
    </div>
  );
}
