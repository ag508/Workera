'use client';

import { Bookmark, CalendarDays, Check, Download, FileText, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { StageMark } from '@/components/brand/ribbon';
import { Status, Tags } from '@/components/ui/display';
import { cn } from '@/lib/cn';
import { after, Tick, Turns } from './scenes';

const PAGES = ['Applications', 'Interviews', 'Messages', 'Jobs', 'Profile'];

/** The candidate's own pages, as they look at an example company. */
function Portal({ page, children }: { page?: string; children: ReactNode }) {
  return (
    <div aria-hidden className="overflow-hidden rounded-lg bg-mist text-sm text-ink shadow-float">
      <div className="px-5 pt-5 sm:px-7">
        <p className="font-display text-lg font-bold">Fernhill</p>
        <div className="mt-3 flex gap-1 overflow-hidden pb-3">
          {page ? PAGES.map((p) => <span key={p} className={cn('rounded-md px-2.5 py-1.5 font-medium', p === page ? 'bg-white' : 'text-slate')}>{p}</span>) : <span className="py-1.5 font-medium text-slate">Product Designer, Berlin</span>}
        </div>
      </div>
      <div className="min-h-88 rounded-t-lg bg-white p-5 sm:p-7">{children}</div>
    </div>
  );
}
const Title = ({ children }: { children: ReactNode }) => <p className="mb-4 font-display text-xl font-extrabold">{children}</p>;
const Action = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn('inline-flex h-10 items-center gap-2 rounded-md bg-forest px-4 font-semibold text-white', className)}>{children}</span>;

const STEPS: { title: string; text: string; view: ReactNode }[] = [
  { title: 'Apply in a few minutes', text: 'No account and no typing the resume again. It is read, the form is filled in, and candidates only check it.', view: (
    <Portal>
      <Title>Apply for this job</Title>
      <p className="flex items-center gap-3 rounded-md bg-tint px-4 py-3 font-medium"><FileText className="size-5 text-forest" />jonas-weber.pdf</p>
      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
        {[['First name', 'Jonas'], ['Last name', 'Weber'], ['Email', 'jonas@example.com'], ['Years of experience', '6']].map(([label, value], i) => (
          <div key={label} className="min-w-0"><p className="mb-1.5 font-medium">{label}</p><p className="flex h-10 items-center overflow-hidden rounded-md px-3 shadow-[inset_0_0_0_1px_var(--color-line-strong)]"><span style={after(0.4 + i * 0.25)} className="animate-show">{value}</span></p></div>
        ))}
      </div>
      <p className="mt-6"><Turns side="start" after={1.8} from={<Action>Send application</Action>} to={<span className="flex h-10 items-center gap-2 text-base font-semibold"><Tick after={1.9} />Your application has arrived</span>} /></p>
    </Portal>
  ) },
  { title: 'See where it stands', text: 'Every application shows its stage in plain words, from received to hired. Changes also arrive by email.', view: (
    <Portal page="Applications">
      <Title>Your applications</Title>
      <ul className="divide-y divide-line border-y border-line">
        {([['Product Designer', 'interview', 'Interview'], ['Frontend Engineer', 'screening', 'In review'], ['Design Lead', 'applied', 'Received']] as const).map(([job, status, label], i) => (
          <li key={job} className="flex h-16 items-center justify-between gap-4">
            <span className="font-semibold">{job}</span>
            {i === 0 ? <Turns after={0.7} from={<StageMark status="screening" label="In review" className="w-36" />} to={<StageMark status={status} label={label} className="w-36" />} /> : <StageMark status={status} label={label} className="w-36" />}
          </li>
        ))}
      </ul>
      <p style={after(1.3)} className="mt-5 flex animate-pop items-center gap-3 rounded-md bg-tint px-4 py-3 font-medium"><CalendarDays className="size-5 text-forest" />Interview on Thursday at 10:00</p>
    </Portal>
  ) },
  { title: 'Be ready for the interview', text: 'Time, place and the link to join, shown in their own time zone. If something moves, they know.', view: (
    <Portal page="Interviews">
      <Title>Your interviews</Title>
      <div style={after(0.2)} className="animate-pop rounded-md bg-mist p-5">
        <div className="flex items-start justify-between gap-3"><div><p className="text-base font-semibold">Thursday, 10:00</p><p className="text-slate">Video call, 60 minutes</p></div><Status tone="active">Scheduled</Status></div>
        <p className="mt-3">Product Designer, with Mara Lindt</p>
        <Action className="mt-4">Join</Action>
      </div>
      <p className="mt-5 text-slate">Times are shown in your own time zone.</p>
    </Portal>
  ) },
  { title: 'Talk to the team', text: 'Questions and answers stay with the application, so nobody searches a mailbox and every reply has its context.', view: (
    <Portal page="Messages">
      <Title>Messages</Title>
      <div className="grid gap-3 text-base">
        <div style={after(0.2)} className="mr-10 animate-pop rounded-lg bg-mist p-4"><p className="text-sm font-semibold">Mara from Fernhill</p><p className="mt-1">Hi Jonas, we would like to meet you. Does Thursday at 10 work?</p></div>
        <div style={after(1)} className="ml-10 animate-pop justify-self-end rounded-lg bg-mint px-4 py-3 text-deep">Thursday is perfect. See you then!</div>
        <div style={after(1.8)} className="mr-10 animate-pop justify-self-start rounded-lg bg-mist px-4 py-3">Great, the invitation is on its way.</div>
      </div>
    </Portal>
  ) },
  { title: 'Answer the offer', text: 'Pay, start date and benefits on one page. Accepting or declining takes one click, and the team sees it right away.', view: (
    <Portal page="Applications">
      <Title>Your offer</Title>
      <p className="font-display text-2xl font-extrabold">$92,000 <span className="font-sans text-base font-normal text-slate">per year</span></p>
      <dl className="mt-4 grid grid-cols-2 gap-4"><div><dt className="text-slate">Start date</dt><dd className="font-medium">March 1</dd></div><div><dt className="text-slate">Answer by</dt><dd className="font-medium">January 20</dd></div><div className="col-span-2"><dt className="text-slate">Benefits</dt><dd className="font-medium">30 days off, learning budget, hybrid work</dd></div></dl>
      <p className="mt-6"><Turns side="start" after={1.2} from={<Action>Accept offer</Action>} to={<span className="flex h-10 items-center gap-2 text-base font-semibold"><Tick after={1.3} />You accepted this offer</span>} /></p>
    </Portal>
  ) },
  { title: 'Find the next job', text: 'The company suggests open jobs that fit their skills, and candidates can save the ones they like.', view: (
    <Portal page="Jobs">
      <Title>Jobs that fit your skills</Title>
      <ul className="divide-y divide-line border-y border-line">
        {[['Senior Product Designer', 'Berlin', ['Figma', 'Prototyping']], ['UX Researcher', 'Remote', ['User research']]].map(([job, place, skills], i) => (
          <li key={job as string} style={after(0.2 + i * 0.25)} className="flex animate-show items-start justify-between gap-4 py-4"><div><p className="text-base font-semibold">{job}</p><p className="mb-2 text-slate">{place}</p><Tags values={skills as string[]} /></div><Bookmark className={cn('size-5 shrink-0 text-forest', i === 0 && 'fill-current')} /></li>
        ))}
      </ul>
    </Portal>
  ) },
  { title: 'Stay in control', text: 'Candidates update their profile, download everything the company has about them, or delete it. Without asking anyone.', view: (
    <Portal page="Profile">
      <Title>Your profile</Title>
      <p className="text-base font-semibold">Jonas Weber</p><p className="mb-3 text-slate">Product designer in Berlin</p>
      <Tags values={['Figma', 'Prototyping', 'User research']} />
      <div className="mt-6 grid gap-2 border-t border-line pt-5">
        <span style={after(0.3)} className="flex animate-pop items-center gap-3 rounded-md bg-mist px-4 py-3 font-semibold"><Download className="size-4 text-forest" />Download my data</span>
        <span style={after(0.5)} className="flex animate-pop items-center gap-3 rounded-md bg-mist px-4 py-3 font-semibold text-red"><Trash2 className="size-4" />Delete my account</span>
      </div>
    </Portal>
  ) },
];

/** Seven things a candidate can do, each with the page where it happens. */
export function CandidateTour() {
  const [open, setOpen] = useState(1);
  return (
    <div className="grid gap-x-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <ul>
        {STEPS.map((step, i) => (
          <li key={step.title} className="border-t border-forest last:border-b">
            <button type="button" aria-expanded={i === open} onClick={() => setOpen(i)} className="flex w-full items-center justify-between gap-4 py-4 text-left font-display text-xl font-bold hover:text-mint focus-visible:outline-mint">
              {step.title}{i === open && <Check className="size-5 text-mint" strokeWidth={3} aria-hidden />}
            </button>
            {i === open && <div className="animate-show pb-6"><p className="max-w-md text-base text-mint">{step.text}</p><div className="mt-6 lg:hidden">{step.view}</div></div>}
          </li>
        ))}
      </ul>
      <div className="max-lg:hidden"><div key={open} className="sticky top-28">{STEPS[open].view}</div></div>
    </div>
  );
}
