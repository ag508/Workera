'use client';

import { useQuery } from '@tanstack/react-query';
import { Load, Pages, RowLink, Section, Table } from '@/components/ui/display';
import { team } from '@/lib/api/team';
import type { AuditEntry } from '@/lib/api/types';
import { formatDateTime, formatDay, fullName, words } from '@/lib/format';
import { useParam } from '@/lib/query';

const VERB: Record<string, string> = { create: 'Added', update: 'Changed', delete: 'Deleted', export: 'Opened or exported', import: 'Imported' };

/** `POST campaigns/:id/send` as "Changed campaign, send". */
function what(e: AuditEntry) {
  if (e.action === 'login') return 'Signed in';
  const steps = (e.description || '').split(' ')[1]?.split('/').filter((p) => p && !p.startsWith(':')) || [];
  const last = steps.at(-1);
  const thing = words(e.entityType || '').toLowerCase().replace(/ies$/, 'y').replace(/s$/, '');
  return `${VERB[e.action] || words(e.action)} ${thing}${last && last !== e.entityType ? `, ${words(last).toLowerCase()}` : ''}`;
}

export function AuditLog() {
  const [page, setPage] = useParam('page', '1');
  const retention = useQuery({ queryKey: ['retention'], queryFn: team.retention });
  const audit = useQuery({ queryKey: ['audit', page], queryFn: () => team.audit(Number(page)), placeholderData: (old) => old });
  return (
    <div className="grid gap-12">
      <Section title="Candidates you have kept for long" note="Privacy law asks you to delete people you no longer need. Open a profile to export or delete it.">
        <Load query={retention} rows={2} empty={(d) => !d.candidates.length && <p className="text-slate">Nobody has been inactive for more than two years.</p>}>
          {(d) => <><p className="mb-3">{d.olderThan2Years} of {d.totalCandidates} candidates had no activity for two years, {d.olderThan5Years} for five.</p><Table head={['Name', 'Last activity']}>{d.candidates.map((c) => <tr key={c.id}><td><RowLink href={`/dashboard/candidates/${c.id}`} sub={c.email}>{fullName(c)}</RowLink></td><td>{formatDay(c.updatedAt)}</td></tr>)}</Table></>}
        </Load>
      </Section>
      <Section title="Audit log" note="Who changed, exported or opened what. It records which fields changed, not their contents.">
        <Load query={audit}>
          {({ data, total }) => (
            <>
              <Table head={['When', 'Who', 'What']}>{data.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{formatDateTime(e.createdAt)}</td><td>{e.userEmail}</td><td>{what(e)}{!!e.metadata?.changes?.length && <span className="block text-slate">{e.metadata.changes.map((c) => words(String(c).replace(/([A-Z])/g, ' $1'))).join(', ')}</span>}</td></tr>)}</Table>
              <Pages page={Number(page)} total={Math.ceil(total / 50)} onChange={setPage} />
            </>
          )}
        </Load>
      </Section>
    </div>
  );
}
