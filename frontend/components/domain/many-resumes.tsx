'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/ui/display';
import { Notice, Select } from '@/components/ui/form';
import { Dialog } from '@/components/ui/overlay';
import { toUpload } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import type { FromFolder } from '@/lib/api/types';
import { fullName, plural } from '@/lib/format';

const READABLE = /\.(pdf|docx|txt)$/i;
const AT_ONCE = 2;
const MOST = 300;

interface Row { file: File; state: 'waiting' | 'reading' | 'done' | 'failed'; result?: FromFolder; problem?: string }

/** A folder, or many files at once. Each goes to the server by itself, so one bad file stops nothing. */
export function ManyResumes({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cache = useQueryClient();
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: team.jobs.list, enabled: open });
  const [jobId, setJobId] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [left, setLeft] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const folder = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const count = (state: Row['state']) => rows.filter((r) => r.state === state).length;
  const finished = count('done') + count('failed');

  const choose = (input: HTMLInputElement) => {
    // Hidden files, and those Word keeps while a document is open.
    const all = [...(input.files || [])].filter((f) => !/^(\.|~\$)|^(thumbs\.db|desktop\.ini)$/i.test(f.name));
    const good = all.filter((f) => READABLE.test(f.name));
    setRows(good.slice(0, MOST).map((file) => ({ file, state: 'waiting' })));
    setLeft([...all.filter((f) => !READABLE.test(f.name)), ...good.slice(MOST)].map((f) => f.name));
    input.value = '';
  };

  const run = async (only: Row['state']) => {
    const queue = rows.flatMap((r, i) => (r.state === only ? [i] : []));
    const set = (i: number, change: Partial<Row>) => setRows((now) => now.map((r, k) => (k === i ? { ...r, ...change } : r)));
    stop.current = false;
    setRunning(true);
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (queue.length && !stop.current) {
        const i = queue.shift()!;
        set(i, { state: 'reading', problem: undefined });
        try {
          set(i, { state: 'done', result: await team.candidates.fromFolder(await toUpload(rows[i].file), jobId || undefined) });
        } catch (error) {
          set(i, { state: 'failed', problem: (error as Error).message });
        }
      }
    }));
    setRunning(false);
    await cache.invalidateQueries();
  };

  const close = () => {
    stop.current = true;
    setRows([]);
    setLeft([]);
    onClose();
  };
  const outcome = ({ isNew, onJob }: FromFolder) => (isNew ? 'Added' : onJob ? 'Known, added to the job' : 'Already there');

  return (
    <Dialog open={open} onClose={close} title="Add many resumes">
      <div className="grid gap-5">
        <p className="text-slate">PDF, Word or text, up to 10 MB each. Scans are read too, but take longer.</p>
        <input ref={folder} type="file" aria-label="Folder with resumes" className="sr-only" tabIndex={-1} {...{ webkitdirectory: '' }} onChange={(e) => choose(e.target)} />
        <input ref={files} type="file" aria-label="Resume files" className="sr-only" tabIndex={-1} multiple accept=".pdf,.docx,.txt" onChange={(e) => choose(e.target)} />
        <div className="flex flex-wrap gap-2">
          <Button look="secondary" disabled={running} onClick={() => folder.current?.click()}>Choose a folder</Button>
          <Button look="secondary" disabled={running} onClick={() => files.current?.click()}>Choose files</Button>
        </div>
        <Select
          label="Add everyone to a job" name="job" optional value={jobId} disabled={running} onChange={(e) => setJobId(e.target.value)}
          placeholder="No job" choices={(jobs.data || []).filter((j) => j.status !== 'closed').map((j) => ({ value: j.id, label: j.title }))}
          hint="Then you can sort them by how well they match. They do not get an email."
        />
        {left.length > 0 && <Notice tone="warning">{plural(left.length, 'file')} left out, because only {MOST} PDF, Word and text files can be read at once: {left.slice(0, 5).join(', ')}{left.length > 5 && ' and others'}.</Notice>}
        {rows.length > 0 && (
          <>
            <div role="status">
              <p className="mb-2 font-semibold">{finished ? `${finished} of ${plural(rows.length, 'resume')} read${count('failed') ? `, ${count('failed')} with a problem` : ''}` : `${plural(rows.length, 'resume')} chosen`}</p>
              <div className="h-1.5 overflow-hidden rounded-full bg-mist"><div className="h-full bg-green transition-[width]" style={{ width: `${(finished / rows.length) * 100}%` }} /></div>
            </div>
            <ul className="max-h-64 divide-y divide-line overflow-y-auto border-y border-line">
              {rows.map((r, i) => (
                <li key={i} className="flex items-start justify-between gap-4 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{r.result ? <Link className="hover:underline" target="_blank" href={`/dashboard/candidates/${r.result.candidate.id}`}>{fullName(r.result.candidate)}</Link> : r.file.name}</span>
                    {(r.problem || r.result) && <span className="block text-slate">{r.problem || r.file.name}</span>}
                  </span>
                  {r.state !== 'waiting' && <Status tone={r.state === 'failed' ? 'bad' : r.state === 'done' && (r.result!.isNew || r.result!.onJob) ? 'active' : 'neutral'}>{r.state === 'reading' ? 'Reading' : r.state === 'failed' ? 'Not added' : outcome(r.result!)}</Status>}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              {running
                ? <><Button look="secondary" onClick={() => { stop.current = true; }}>Stop</Button><span className="text-slate">Keep this page open.</span></>
                : count('waiting') ? <Button onClick={() => run('waiting')}>{finished ? 'Go on' : `Add ${plural(rows.length, 'resume')}`}</Button>
                : <><Button onClick={close}>Done</Button>{count('failed') > 0 && <Button look="secondary" onClick={() => run('failed')}>Try the others again</Button>}</>}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
