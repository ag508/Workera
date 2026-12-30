'use client';

import { useQuery } from '@tanstack/react-query';
import { StageMark } from '@/components/brand/ribbon';
import { useCompany } from '@/components/shell/portal-shell';
import { Button, ButtonLink } from '@/components/ui/button';
import { Empty, Facts, Load, PageHeader } from '@/components/ui/display';
import { Confirm } from '@/components/ui/overlay';
import { portal } from '@/lib/api/portal';
import type { MyApplication } from '@/lib/api/types';
import { formatDay } from '@/lib/format';
import { CANDIDATE_LABEL, STAGES } from '@/lib/labels';
import { useAction } from '@/lib/query';

export default function MyApplicationsPage() {
  const company = useCompany().data;
  const query = useQuery({ queryKey: ['my-applications'], queryFn: portal.applications.list });
  const browse = company && <ButtonLink look="secondary" href={`/careers/${company.slug}`}>Browse jobs</ButtonLink>;
  return (
    <>
      <PageHeader title="Your applications">{browse}</PageHeader>
      <Load query={query} empty={(d) => !d.length && <Empty title="No applications yet" action={browse}>Everything you apply for with this email address appears here.</Empty>}>
        {(all) => <ul className="divide-y divide-line border-y border-line">{all.map((a) => <Item key={a.id} application={a} />)}</ul>}
      </Load>
    </>
  );
}

function Item({ application: a }: { application: MyApplication }) {
  const withdraw = useAction(() => portal.applications.withdraw(a.id), { done: 'Application withdrawn' });
  const answer = useAction((accept: boolean) => portal.applications.answerOffer(a.id, accept), { done: (_, accept) => (accept ? 'Offer accepted. Congratulations!' : 'Offer declined') });
  const open = !['hired', 'rejected', 'withdrawn'].includes(a.status);
  // "Shortlisted" stays between the recruiters: the strip shows it like screening.
  const status = a.status === 'shortlisted' ? 'screening' : a.status;
  return (
    <li className="py-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div><h2 className="text-lg">{a.job.title}</h2><p className="text-slate">{[a.job.company, a.job.location].filter(Boolean).join(', ')}</p><p className="text-slate">Applied {formatDay(a.appliedAt)}</p></div>
        <div className="flex items-center gap-4">
          <StageMark status={status} reached={STAGES.indexOf('applied')} label={CANDIDATE_LABEL[a.status]} />
          {open && !a.offer && <Confirm title="Withdraw this application?" body={`${a.job.company || 'The company'} will no longer consider you for ${a.job.title}. You can apply again while the job is open.`} confirm="Withdraw" onConfirm={() => withdraw.mutateAsync()} trigger={(ask) => <Button look="quiet" size="sm" onClick={ask}>Withdraw</Button>} />}
        </div>
      </div>
      {a.offer && (
        <div className="mt-5 rounded-lg bg-tint p-6">
          <h3 className="mb-4 text-lg">{a.offer.response === 'accepted' ? 'You accepted this offer' : a.offer.response === 'declined' ? 'You declined this offer' : 'You have an offer'}</h3>
          <Facts items={[['Compensation', a.offer.compensation], ['Start date', formatDay(a.offer.startDate)], ['Please answer by', !a.offer.response && formatDay(a.offer.responseDeadline)], ['Benefits', a.offer.benefits]]} />
          {!a.offer.response && a.status === 'offer' && (
            <div className="mt-6 flex flex-wrap gap-2">
              <Button busy={answer.isPending} onClick={() => answer.mutate(true)}>Accept offer</Button>
              <Confirm title="Decline this offer?" body="The company is told right away, and your application ends." confirm="Decline offer" onConfirm={() => answer.mutateAsync(false)} trigger={(ask) => <Button look="secondary" onClick={ask}>Decline</Button>} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
