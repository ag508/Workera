'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ManyResumes } from '@/components/domain/many-resumes';
import { Button } from '@/components/ui/button';
import { Empty, Load, PageHeader, Pages, RowLink, Table, Tabs, Tags } from '@/components/ui/display';
import { Form, Input, Notice, SearchBox, Textarea } from '@/components/ui/form';
import { Dialog, Menu } from '@/components/ui/overlay';
import { save as saveFile, toUpload } from '@/lib/api/client';
import { team } from '@/lib/api/team';
import { parseCsv, toCsv } from '@/lib/csv';
import { formatDay, fullName, plural, splitList } from '@/lib/format';
import { useAction, useParam } from '@/lib/query';
import { useCan } from '@/lib/session';

const PAGE = 25;

export default function CandidatesPage() {
  const can = useCan();
  const [adding, setAdding] = useParam('add');
  const [importing, setImporting] = useState(false);
  const [many, setMany] = useState(false);
  const [mode, setMode] = useParam('by', 'words');
  return (
    <>
      <PageHeader title="Candidates">
        {can.write && <><Button look="secondary" onClick={() => setImporting(true)}>Import a list</Button><Button look="secondary" onClick={() => setMany(true)}>Add many resumes</Button><Button onClick={() => setAdding('1')}>Add candidate</Button></>}
      </PageHeader>
      <Tabs value={mode} onChange={setMode} items={[{ value: 'words', label: 'Everyone' }, { value: 'need', label: 'Search by need' }]} />
      {mode === 'need' ? <ByNeed /> : <Everyone />}
      <AddDialog open={!!adding} onClose={() => setAdding('')} />
      <ManyResumes open={many} onClose={() => setMany(false)} />
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </>
  );
}

function Everyone() {
  const can = useCan();
  const [search, setSearch] = useParam('q');
  const [page, setPage] = useParam('page', '1');
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<'tag' | 'email' | 'delete'>();
  const filters = { searchTerm: search || undefined, page: Number(page), limit: PAGE };
  const query = useQuery({ queryKey: ['candidates', filters], queryFn: () => team.candidates.search(filters), placeholderData: (old) => old });
  const done = () => { setDialog(undefined); setSelected([]); };
  const tag = useAction((tags: string[]) => team.candidates.tag(selected, tags), { done: 'Tags added', then: done, quiet: true });
  const email = useAction((v: { subject: string; message: string }) => team.candidates.email(selected, v.subject, v.message), { done: (r) => `Sent to ${plural(r.sent, 'person', 'people')}${r.waiting ? `, ${r.waiting} waiting for another try` : ''}${r.failed ? `, ${r.failed} skipped or failed` : ''}`, then: done, quiet: true });
  const remove = useAction(() => team.candidates.remove(selected), { done: (r) => `${plural(r.deleted, 'candidate')} deleted${r.failed ? `, ${r.failed} could not be deleted` : ''}`, then: done });
  const exportCsv = useAction(() => team.candidates.exportMany(selected), { then: (rows) => saveFile(new Blob([toCsv(rows)], { type: 'text/csv' }), 'candidates.csv') });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox value={search} onSearch={setSearch} placeholder="Find by name, email or skill" />
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-3">
            <span className="text-slate">{selected.length} selected</span>
            <Button size="sm" look="quiet" onClick={() => setSelected([])}>Clear</Button>
            <Menu trigger={<Button size="sm">With selected</Button>} items={[
              { label: 'Add tags', onSelect: () => setDialog('tag') },
              { label: 'Send an email', onSelect: () => setDialog('email') },
              { label: 'Export as CSV', onSelect: () => exportCsv.mutate() },
              { label: 'Delete', danger: true, onSelect: () => setDialog('delete') },
            ]} />
          </div>
        )}
      </div>
      <Load query={query} empty={(d) => !d.data.length && (search
        ? <Empty title={`No candidate matches "${search}"`} action={<Button look="secondary" onClick={() => setSearch('')}>Show everyone</Button>} />
        : <Empty title="No candidates yet">People who apply are added by themselves. You can also add a folder of resumes, or import a list.</Empty>)}>
        {({ data, pagination }) => (
          <>
            <Table head={[...(can.write ? [{ label: 'Select', hide: true }] : []), 'Name', 'Location', 'Skills', 'Tags', 'Added']}>
              {data.map((c) => (
                <tr key={c.id}>
                  {can.write && <td className="w-8"><input type="checkbox" aria-label={`Select ${fullName(c)}`} className="size-4 cursor-pointer accent-forest" checked={selected.includes(c.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id))} /></td>}
                  <td><RowLink href={`/dashboard/candidates/${c.id}`} sub={c.email}>{fullName(c)}</RowLink></td>
                  <td>{c.location}</td>
                  <td className="min-w-48"><Tags values={c.skills} limit={4} /></td>
                  <td><Tags values={c.tags} limit={3} /></td>
                  <td className="whitespace-nowrap">{formatDay(c.createdAt)}</td>
                </tr>
              ))}
            </Table>
            <Pages page={pagination.page} total={pagination.totalPages} onChange={setPage} />
          </>
        )}
      </Load>
      <Dialog open={dialog === 'tag'} onClose={() => setDialog(undefined)} title={`Tag ${plural(selected.length, 'candidate')}`}>
        <Form submit="Add tags" onSubmit={(v) => tag.mutateAsync(splitList(v.tags))}><Input label="Tags" name="tags" hint="Separate with commas" autoFocus /></Form>
      </Dialog>
      <Dialog open={dialog === 'email'} onClose={() => setDialog(undefined)} title={`Email ${plural(selected.length, 'candidate')}`}>
        <Form submit="Send email" onSubmit={(v) => email.mutateAsync({ subject: v.subject, message: v.message })}>
          <Input label="Subject" name="subject" /><Textarea label="Message" name="message" rows={8} hint="Everyone gets their own email. People who unsubscribed are skipped." />
        </Form>
      </Dialog>
      <Dialog open={dialog === 'delete'} onClose={() => setDialog(undefined)} title={`Delete ${plural(selected.length, 'candidate')}?`}>
        <p className="mb-6 text-slate">Their profile, resumes, applications, interviews and messages are removed for good.</p>
        <Form submit="Delete for good" look="danger" onSubmit={() => remove.mutateAsync()}>{null}</Form>
      </Dialog>
    </>
  );
}

function ByNeed() {
  const [need, setNeed] = useParam('need');
  const query = useQuery({ queryKey: ['need', need], queryFn: () => team.search.candidates(need), enabled: !!need });
  return (
    <>
      <Form key={need} className="mb-7 max-w-2xl" submit="Find people" onSubmit={async (v) => setNeed(v.need)}>
        <Textarea label="Who are you looking for?" name="need" rows={3} defaultValue={need} placeholder="Backend engineer with Node.js and PostgreSQL who has led a small team" />
      </Form>
      {need && (
        <Load query={query} empty={(d) => !d.results.length && <Empty title="No one fits this description">Name skills or tools rather than qualities; those are what resumes mention.</Empty>}>
          {({ results, mode, terms }) => (
            <>
              <p className="mb-3 text-slate">{mode === 'semantic' ? 'Ordered by how close each resume is to your description.' : `Ordered by how many of these words each profile mentions: ${terms.join(', ')}.`}</p>
              <Table head={['Name', 'Location', 'Mentions', { label: 'Fit', right: true }]}>
                {results.map(({ candidate: c, matched, score }) => (
                  <tr key={c.id}><td><RowLink href={`/dashboard/candidates/${c.id}`} sub={c.email}>{fullName(c)}</RowLink></td><td>{c.location}</td><td><Tags values={matched.length ? matched : c.skills} limit={6} /></td><td className="tabular text-right font-semibold">{Math.round(score)}%</td></tr>
                ))}
              </Table>
            </>
          )}
        </Load>
      )}
    </>
  );
}

function AddDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const then = (c: { id: string }) => router.push(`/dashboard/candidates/${c.id}`);
  const fromResume = useAction(async (file: File) => team.candidates.fromResume(await toUpload(file)), { done: 'Candidate added from the resume', quiet: true, then });
  const create = useAction(team.candidates.create, { done: 'Candidate added', quiet: true, then });
  return (
    <Dialog open={open} onClose={onClose} title="Add a candidate">
      <Form
        submit="Read resume"
        onSubmit={async (_, form) => {
          const file = new FormData(form).get('resume') as File;
          await fromResume.mutateAsync(file);
        }}
      >
        <Input label="From a resume" name="resume" type="file" accept=".pdf,.docx,.txt" className="py-2" hint="PDF, Word or text, up to 10 MB. Name, contact details and skills are filled in for you." />
      </Form>
      <h3 className="mt-8 mb-4 border-t border-line pt-6 text-base">Or enter the details</h3>
      <Form
        submit="Add candidate"
        onSubmit={(v) => create.mutateAsync({ firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.phone || undefined, location: v.location || undefined, skills: splitList(v.skills) })}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="First name" name="firstName" /><Input label="Last name" name="lastName" />
          <Input label="Email" name="email" type="email" /><Input label="Phone" name="phone" type="tel" optional />
        </div>
        <Input label="Location" name="location" optional /><Input label="Skills" name="skills" optional hint="Separate with commas" />
      </Form>
    </Dialog>
  );
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const run = useAction(team.candidates.importMany, { quiet: true });
  return (
    <Dialog open={open} onClose={() => { run.reset(); onClose(); }} title="Import candidates">
      <Form
        submit="Import"
        onSubmit={async (_, form) => {
          const text = await (new FormData(form).get('file') as File).text();
          const rows = parseCsv(text).map((r) => ({
            firstName: r.firstname || r.name?.split(' ')[0],
            lastName: r.lastname || r.surname || r.name?.split(' ').slice(1).join(' ') || '',
            email: r.email || r.emailaddress,
            phone: r.phone || undefined,
            location: r.location || r.city || undefined,
            skills: splitList((r.skills || '').replace(/;/g, ',')),
          }));
          if (!rows.length) throw new Error('This file has no rows below its header.');
          if (!rows.some((r) => r.email)) throw new Error('No email addresses found. The first row must name the columns, one of them "email".');
          await run.mutateAsync(rows);
        }}
      >
        <Input label="CSV file" name="file" type="file" accept=".csv,text/csv" className="py-2" hint="Columns: firstName, lastName, email, phone, location, skills. Up to 1000 people; skills separated by semicolons." />
      </Form>
      {run.data && (
        <Notice className="mt-5" tone={run.data.failed ? 'warning' : 'info'}>
          {plural(run.data.imported, 'candidate')} added.{run.data.failed > 0 && ` ${run.data.failed} left out:`}
          {run.data.failed > 0 && <ul className="mt-1 max-h-40 overflow-y-auto font-normal">{run.data.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </Notice>
      )}
    </Dialog>
  );
}
