'use client';

import { GripVertical, Mail, MapPin, Upload } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Status, Tabs, Tags } from '@/components/ui/display';
import { cn } from '@/lib/cn';
import { after, Sheet, Tick } from './scenes';
import { PRODUCT } from '@/lib/company';

function BudgetScene() {
  const centers = [['Design', 24, 38], ['Engineering', 52, 21], ['Sales', 35, 0]] as const;
  return (
    <Sheet title="Hiring budget" note="By cost center">
      <ul className="grid gap-5">
        {centers.map(([name, used, reserved], i) => (
          <li key={name}>
            <span className="flex justify-between"><span className="font-semibold">{name}</span><span className="text-slate">{100 - used - reserved}% free</span></span>
            <span className="mt-2 flex h-4 gap-0.5 overflow-hidden rounded-sm bg-mist">
              <span style={{ ...after(0.2 + i * 0.15), width: `${used}%` }} className="origin-left animate-fill bg-forest" />
              <span style={{ ...after(0.7 + i * 0.15), width: `${reserved}%` }} className="origin-left animate-fill bg-mint" />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-5 flex gap-5 text-slate"><span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-forest" />Used</span><span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-mint" />Reserved</span></p>
    </Sheet>
  );
}

function FormScene() {
  const questions = [['Resume', 'File'], ['Years of experience', 'Number'], ['When could you start?', 'Date'], ['Which tools do you use?', 'Several choices']];
  return (
    <Sheet title="Application form" note="For Product Designer">
      <ul className="grid gap-2">
        {questions.map(([q, type], i) => (
          <li key={q} style={after(0.2 + i * 0.25)} className={cn('flex animate-pop items-center gap-3 rounded-md px-3 py-3', i === 3 ? 'bg-tint' : 'bg-mist')}>
            <GripVertical className="size-4 text-stone" /><span className="flex-1 font-semibold">{q}</span><span className="text-slate">{type}</span>
          </li>
        ))}
      </ul>
      <p style={after(1.4)} className="mt-4 flex animate-show items-center gap-2 font-medium"><Tick after={1.5} />Saved for this job</p>
    </Sheet>
  );
}

function ProfileScene() {
  return (
    <Sheet title="Aiko Mori" note="Frontend engineer">
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-slate"><span className="flex items-center gap-1.5"><MapPin className="size-4" />Hamburg</span><span className="flex items-center gap-1.5"><Mail className="size-4" />aiko@example.com</span></p>
      <div style={after(0.3)} className="mt-4 animate-pop"><Tags values={['React', 'TypeScript', 'Accessibility', 'silver medalist']} /></div>
      <ul className="mt-5 divide-y divide-line border-y border-line">
        {[['Frontend Engineer', 'Screening'], ['Design Engineer', 'Interviewed in May']].map(([job, state]) => <li key={job} className="flex justify-between py-3"><span className="font-semibold">{job}</span><span className="text-slate">{state}</span></li>)}
      </ul>
      <p style={after(0.9)} className="mt-4 flex animate-pop items-center gap-3 rounded-md bg-tint px-4 py-3 font-medium"><Upload className="size-4 text-forest" />people.csv: 214 added, 6 already known</p>
    </Sheet>
  );
}

function AgendaScene() {
  const rows = [['9:00', 'Diana Demir', 'Phone call', 'Confirmed'], ['10:00', 'Jonas Weber', 'Video call', 'Scheduled'], ['14:30', 'Tessa Lee', 'Final interview', 'Scheduled']];
  return (
    <Sheet title="Thursday" note="3 interviews">
      <ul className="divide-y divide-line border-t border-line">
        {rows.map(([time, who, kind, state], i) => (
          <li key={who} style={after(0.2 + i * 0.2)} className="flex animate-show items-center gap-4 py-3.5"><span className="tabular w-11 font-semibold">{time}</span><span className="flex-1"><span className="block font-semibold">{who}</span><span className="text-slate">{kind}</span></span><Status tone={state === 'Confirmed' ? 'good' : 'active'}>{state}</Status></li>
        ))}
      </ul>
      <p style={after(1)} className="mt-3 flex animate-pop items-center gap-3 rounded-md bg-tint px-4 py-3 font-medium"><Tick after={1.1} />Added to Google Calendar</p>
    </Sheet>
  );
}

function CampaignScene() {
  return (
    <Sheet title="New role for Go engineers" note="Email campaign">
      <p className="font-medium">Goes to people who know</p>
      <div style={after(0.2)} className="mt-2 animate-pop"><Tags values={['Go', 'Kubernetes']} /></div>
      <p className="mt-4"><span style={after(0.5)} className="tabular inline-block animate-pop font-display text-2xl font-extrabold">38</span> <span className="text-slate">people, without those who unsubscribed</span></p>
      <div style={after(0.9)} className="mt-4 animate-pop rounded-md bg-mist p-4"><p>Hi <span className="rounded-sm bg-mint px-1.5 py-0.5 font-semibold text-deep">Leila</span>,</p><p className="mt-2">we are opening a role that made us think of you.</p></div>
      <p className="mt-4 text-slate">Goes out Monday, 9:00</p>
    </Sheet>
  );
}

function TeamScene() {
  const people = [['Mara Lindt', 'Hiring manager', ''], ['Priya Nair', 'Viewer', 'HR partner'], ['Omar Haddad', 'Viewer', 'Finance'], ['Sarah Jenkins', 'Recruiter', '']];
  return (
    <Sheet title="Team" note="Who can do what, and who approves">
      <ul className="divide-y divide-line border-t border-line">
        {people.map(([who, role, approves], i) => (
          <li key={who} style={after(0.15 + i * 0.15)} className="flex animate-show items-center justify-between gap-3 py-3.5"><span><span className="block font-semibold">{who}</span><span className="text-slate">{role}</span></span>{approves && <Status tone="active">Approves as {approves}</Status>}</li>
        ))}
      </ul>
    </Sheet>
  );
}

const AREAS: { value: string; label: string; scene: ReactNode; features: [string, string][] }[] = [
  { value: 'requests', label: 'Requests and budget', scene: <BudgetScene />, features: [
    ['Headcount requests', 'New positions, replacements and talent pools, with a reason, a salary range and a start date.'],
    ['Approval rules', 'Decide who has to agree, by salary, grade, headcount, department or cost center.'],
    ['Reminders', 'Approvers are reminded before their time is up. After that, the request is passed on.'],
    ['Live budget', 'Submitting reserves the cost, hiring books it, cancelling frees it again.'],
    ['Several openings', 'Ask for five people once and see how many are hired so far.'],
    ['Complete history', 'Every decision and comment stays with the request.'],
  ] },
  { value: 'jobs', label: 'Jobs and careers page', scene: <FormScene />, features: [
    ['Your careers page', 'Your name, logo and headline, with every open job. Nothing to install.'],
    ['Drafted descriptions', 'Start from a written draft and make it yours.'],
    ['Your own questions', 'Text, numbers, dates, choices and files, required or not, for each job.'],
    ['Links that remember', 'One link for each place you share a job, so you know what works.'],
    ['Job boards', 'Choose where a job goes when you publish it. Changes follow, and closing it takes it down.'],
    ['Applications in one place', 'What job boards send to your mailbox becomes an applicant, sorted by match if you like.'],
    ['Copy, close, reopen', 'Hiring for the same role again takes a minute.'],
  ] },
  { value: 'people', label: 'Candidates', scene: <ProfileScene />, features: [
    ['Resumes read for you', 'Contact details, skills and experience are filled in from PDF, Word and text files, even scanned ones, one by one or a folder at once.'],
    ['Match with the job', 'A score with its reasons: what speaks for someone, and what is missing.'],
    ['One person, one record', 'All applications, interviews and messages of a person in one place.'],
    ['Import and export', 'Bring your existing list as a CSV file, and take it with you any time.'],
    ['Tags and notes', 'Remember the runner-up for next time.'],
    ['Search by need', 'Describe who you are looking for instead of guessing keywords.'],
  ] },
  { value: 'interviews', label: 'Interviews and offers', scene: <AgendaScene />, features: [
    ['Every kind', 'Phone, video, in person, technical, HR and final interviews.'],
    ['Meeting links', 'From Google Meet or Zoom, or paste your own.'],
    ['Calendar', 'Interviews appear in Google Calendar once you connect it.'],
    ['Changes that arrive', 'When you move or cancel an interview, the candidate gets an email.'],
    ['Structured feedback', 'Rating, strengths, concerns and a clear recommendation from each interviewer.'],
    ['Offers online', 'Pay, start date, benefits and a deadline, accepted or declined with one click.'],
  ] },
  { value: 'messages', label: 'Messages and campaigns', scene: <CampaignScene />, features: [
    ['Shared inbox', 'Talk to candidates where their application is. What they answer by email appears there too.'],
    ['Email campaigns', 'Tell past candidates about a new role, each addressed by name.'],
    ['The right audience', 'Choose people by their skills and see who will get it before you send.'],
    ['Scheduling', 'Send now or later. Pause and continue while it runs.'],
    ['Unsubscribe built in', `Every campaign has the link, and ${PRODUCT} respects it from then on.`],
    ['Notifications', 'Approvals, messages, interviews and applications show up as they happen.'],
  ] },
  { value: 'team', label: 'Team and setup', scene: <TeamScene />, features: [
    ['Four roles', 'Admin, recruiter, hiring manager and viewer.'],
    ['Approvers', 'Give people a say as HR partner, finance, department head or executive.'],
    ['Your organization', 'Departments, locations, job grades with salary ranges, and cost centers.'],
    ['Invitations', 'Teammates get an email and choose their own password.'],
    ['Audit log', 'Who changed, exported or opened what, and when.'],
    ['Connections', 'Google Calendar and Meet, Zoom, and your own email provider.'],
  ] },
];

/** Everything the product does, one area at a time. */
export function Features() {
  const [value, setValue] = useState(AREAS[0].value);
  const area = AREAS.find((a) => a.value === value)!;
  return (
    <>
      <Tabs value={value} onChange={setValue} items={AREAS} />
      <div className="grid items-center gap-x-14 gap-y-12 pt-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <dl className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
          {area.features.map(([name, text]) => <div key={name}><dt className="font-display text-lg font-bold">{name}</dt><dd className="mt-1.5 text-base text-slate">{text}</dd></div>)}
        </dl>
        <div aria-hidden key={value} className="flex items-center rounded-sheet bg-mist p-5 sm:p-8 lg:min-h-[30rem]">{area.scene}</div>
      </div>
    </>
  );
}
