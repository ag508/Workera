import { CalendarDays, Check, FileText, Link2, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { StageMark } from '@/components/brand/ribbon';
import { Status, Tags } from '@/components/ui/display';
import { cn } from '@/lib/cn';
import { APPROVER } from '@/lib/labels';

/*
 * Small pictures of the product for the landing page, built from the same parts
 * as the app, so they change with it. All people and numbers are examples.
 */

export const after = (seconds: number) => ({ '--after': `${seconds}s` }) as React.CSSProperties;

export const Tick = ({ after: seconds }: { after: number }) => (
  <span style={after(seconds)} className="grid size-6 animate-pop place-items-center rounded-full bg-forest text-white"><Check className="size-3.5" strokeWidth={3} /></span>
);

export function Sheet({ title, note, children, className }: { title: string; note: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('w-full rounded-lg bg-white p-5 shadow-float sm:p-6', className)}>
      <p className="font-display text-lg font-bold">{title}</p>
      <p className="text-slate">{note}</p>
      <div className="mt-5">{children}</div>
    </div>
  );
}

/** Two states in one place; the first gives way to the second. */
export function Turns({ after: seconds, from, to, side = 'end' }: { after: number; from: ReactNode; to: ReactNode; side?: 'start' | 'end' }) {
  return (
    <span className={cn('grid [&>*]:col-start-1 [&>*]:row-start-1', side === 'end' ? 'justify-items-end' : 'justify-items-start')}>
      <span style={after(seconds)} className="animate-hide opacity-0">{from}</span>
      <span style={after(seconds + 0.15)} className="animate-pop">{to}</span>
    </span>
  );
}

export function RequestScene() {
  return (
    <Sheet title="Product Designer" note="Requested by Mara Lindt, Design">
      <div className="flex justify-between font-medium"><span>Hiring budget</span><span className="tabular">$95,000 of $400,000</span></div>
      <div className="mt-2 h-3 overflow-hidden rounded-sm bg-mist"><div style={after(0.3)} className="h-full w-[24%] origin-left animate-fill bg-green" /></div>
      <ol className="mt-6 divide-y divide-line border-t border-line">
        {[APPROVER.HRBP, APPROVER.FINANCE, APPROVER.DEPT_HEAD].map((who, i) => (
          <li key={who} className="flex h-14 items-center justify-between"><span className="font-semibold">{who}</span><Turns after={0.9 + i * 0.6} from={<Status tone="warning">Waiting</Status>} to={<span className="flex items-center gap-2 font-medium">Approved <Tick after={1 + i * 0.6} /></span>} /></li>
        ))}
      </ol>
    </Sheet>
  );
}

export function PublishScene() {
  const links = [['LinkedIn', 18], ['Newsletter', 7], ['Referral', 4]] as const;
  return (
    <Sheet title="Work at Fernhill" note="Your careers page">
      <div style={after(0.3)} className="flex animate-pop items-center justify-between gap-3 rounded-md bg-tint px-4 py-3.5">
        <span><span className="block font-semibold">Product Designer</span><span className="text-slate">Berlin, Hybrid</span></span>
        <Status tone="good">New</Status>
      </div>
      <p className="mt-6 mb-1 font-semibold">Where people come from</p>
      <ul className="divide-y divide-line">
        {links.map(([name, count], i) => (
          <li key={name} className="grid h-12 grid-cols-[7.5rem_1fr_1.5rem] items-center gap-3">
            <span style={after(0.8 + i * 0.2)} className="flex animate-show items-center gap-2"><Link2 className="size-4 text-forest" />{name}</span>
            <span style={{ ...after(1 + i * 0.2), width: `${(count / 18) * 100}%` }} className="h-3 origin-left animate-fill rounded-r-sm bg-forest" />
            <span style={after(1.4 + i * 0.2)} className="tabular animate-show text-right font-semibold">{count}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function ApplyScene() {
  const facts = [['Name', 'Jonas Weber'], ['Location', 'Berlin'], ['Experience', '6 years']] as const;
  return (
    <div className="relative w-full pb-2 pl-10 sm:pl-24">
      <div className="absolute top-8 left-0 w-44 -rotate-6 rounded-md bg-white p-4 shadow-float sm:w-52">
        <FileText className="size-6 text-forest" />
        <div className="mt-3 grid gap-2">{[70, 45, 0, 95, 88, 92, 0, 90, 60, 84, 72].map((w, i) => <span key={i} className={cn('h-1.5 rounded-full', w && 'bg-line')} style={{ width: `${w}%` }} />)}</div>
        <div className="absolute inset-0 overflow-hidden rounded-md"><div className="h-16 animate-[scan_1.5s_.3s_cubic-bezier(.5,0,.5,1)_both] border-b-2 border-green bg-green/20" /></div>
      </div>
      <Sheet title="New application" note="Filled in from the resume" className="relative ml-auto max-w-80">
        <dl className="grid gap-3.5">
          {facts.map(([label, value], i) => (
            <div key={label}><dt className="text-slate">{label}</dt><dd style={after(0.8 + i * 0.35)} className="animate-show text-base font-semibold">{value}</dd></div>
          ))}
          <div><dt className="mb-1.5 text-slate">Skills</dt><dd style={after(1.9)} className="animate-pop"><Tags values={['Figma', 'Prototyping', 'User research']} /></dd></div>
        </dl>
      </Sheet>
    </div>
  );
}

export function ChooseScene() {
  const people = [['Jonas Weber', 92, 'shortlisted'], ['Aiko Mori', 84, 'screening'], ['Leila Haddad', 71, 'screening'], ['Tom Reyes', 48, 'applied']] as const;
  return (
    <Sheet title="Applicants" note="Compared with what the job asks for">
      <ul className="divide-y divide-line border-t border-line">
        {people.map(([name, score, stage], i) => (
          <li key={name} style={after(0.15 + i * 0.12)} className="grid animate-show grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-3.5">
            <span className="font-semibold">{name}</span>
            <StageMark status={stage} className="w-40" />
            <span className="col-span-2 flex items-center gap-3">
              <span className="h-2 flex-1 overflow-hidden rounded-sm bg-mist"><span style={{ ...after(0.4 + i * 0.15), width: `${score}%` }} className="block h-full origin-left animate-fill bg-green" /></span>
              <span className="tabular w-10 text-right font-medium">{score}%</span>
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function InterviewScene() {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const busy = new Set([1, 5, 7, 8, 14]);
  return (
    <Sheet title="Interview with Jonas Weber" note="Thursday, 10:00, video call">
      <div className="grid grid-cols-5 gap-1.5 text-center">
        {days.map((d) => <span key={d} className="pb-1 text-xs font-medium text-slate">{d}</span>)}
        {Array.from({ length: 15 }, (_, i) => (
          <span key={i} className={cn('relative h-9 rounded-sm', busy.has(i) ? 'bg-line' : 'bg-mist')}>
            {i === 8 && <span style={after(0.5)} className="absolute -inset-1 grid animate-pop place-items-center rounded-md bg-forest text-white shadow-float"><CalendarDays className="size-4" /></span>}
          </span>
        ))}
      </div>
      <div style={after(1.4)} className="mt-5 animate-pop rounded-md bg-tint p-4">
        <div className="flex items-center justify-between">
          <span className="font-semibold">Feedback from Mara</span>
          <span className="flex text-forest" role="img" aria-label="5 of 5">{[0, 1, 2, 3, 4].map((i) => <Star key={i} style={after(1.7 + i * 0.1)} className="size-4 animate-pop fill-current" />)}</span>
        </div>
        <p className="mt-1.5">Explains decisions clearly. Would hire.</p>
      </div>
    </Sheet>
  );
}

export function OfferScene() {
  return (
    <div className="w-full">
      <Sheet title="Your offer from Fernhill" note="Product Designer, starting March 1">
        <p className="font-display text-2xl font-extrabold">$92,000 <span className="font-sans text-base font-normal text-slate">per year</span></p>
        <div className="mt-6">
          <Turns
            side="start"
            after={1}
            from={<span className="inline-flex h-10 items-center rounded-md bg-forest px-4 font-semibold text-white">Accept offer</span>}
            to={<span className="inline-flex h-10 items-center gap-2 font-semibold"><Tick after={1.2} />Accepted by Jonas</span>}
          />
        </div>
      </Sheet>
      <ul className="mt-4 grid gap-2">
        {['Position filled, 1 of 1 hired', '$92,000 booked to the hiring budget', 'Job closed on the careers page'].map((t, i) => (
          <li key={t} style={after(1.7 + i * 0.25)} className="flex animate-pop items-center gap-3 rounded-md bg-white px-4 py-3 font-medium shadow-float"><Tick after={1.8 + i * 0.25} />{t}</li>
        ))}
      </ul>
    </div>
  );
}
