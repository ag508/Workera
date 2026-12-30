'use client';

import { Button } from '@/components/ui/button';
import { Prose, Tags } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import type { Resume } from '@/lib/api/types';
import { formatDay } from '@/lib/format';
import { useAction } from '@/lib/query';

export function ResumeView({ resumes, name }: { resumes?: Resume[]; name: string }) {
  const open = useAction((r: Resume) => team.file(r.fileUrl!, `${name} resume`));
  const resume = [...(resumes || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!resume) return <p className="text-slate">No resume on file.</p>;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3 text-slate">
        Added {formatDay(resume.createdAt)}
        {resume.fileUrl && <Button size="sm" look="secondary" busy={open.isPending} onClick={() => open.mutate(resume)}>Download file</Button>}
      </div>
      {resume.summary && <Prose>{resume.summary}</Prose>}
      <Tags values={resume.skills} />
      {!!resume.experience?.length && (
        <div><h3 className="mb-3 text-base">Experience</h3>
          <ul className="grid gap-4">{resume.experience.map((e, i) => (
            <li key={i} className="border-l-[3px] border-mint pl-4">
              <p className="font-semibold">{[e.position, e.company].filter(Boolean).join(', ')}</p>
              {(e.startDate || e.endDate) && <p className="text-slate">{[e.startDate, e.endDate].filter(Boolean).join(' to ')}</p>}
              {e.description && <p className="mt-1 whitespace-pre-line">{e.description}</p>}
            </li>
          ))}</ul>
        </div>
      )}
      {!!resume.education?.length && (
        <div><h3 className="mb-3 text-base">Education</h3>
          <ul className="grid gap-2">{resume.education.map((e, i) => <li key={i}><span className="font-semibold">{[e.degree, e.field].filter(Boolean).join(', ') || e.institution}</span><span className="block text-slate">{[e.degree || e.field ? e.institution : null, e.year].filter(Boolean).join(', ')}</span></li>)}</ul>
        </div>
      )}
      {resume.rawText && (
        <details><summary className="font-semibold text-forest">Show the full text</summary><p className="mt-3 max-h-[32rem] overflow-y-auto rounded-md bg-mist p-4 whitespace-pre-wrap">{resume.rawText}</p></details>
      )}
    </div>
  );
}
