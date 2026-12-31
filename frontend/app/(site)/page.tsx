import { Check, Minus, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { CandidateTour } from '@/components/site/candidate';
import { Features } from '@/components/site/features';
import { Finder } from '@/components/site/finder';
import { Hero } from '@/components/site/hero';
import { Numbers } from '@/components/site/numbers';
import { Story } from '@/components/site/story';
import { ButtonLink } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { ROLE } from '@/lib/labels';
import { COMPANY, PRODUCT, SITE_URL } from '@/lib/company';

const ABOUT = `${PRODUCT} is hiring and applicant tracking software: headcount approvals, job posts, applicants, interviews and offers in one place.`;

export const metadata: Metadata = {
  title: { absolute: `${PRODUCT} | Hiring and applicant tracking software` },
  description: ABOUT,
};

/** Tells search engines what the name stands for, and who is behind it. */
const SCHEMA = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': `${SITE_URL}/#company`, name: COMPANY.name, url: COMPANY.website, email: COMPANY.email, telephone: COMPANY.phone, sameAs: [COMPANY.linkedin] },
    { '@type': 'WebSite', name: PRODUCT, alternateName: `${PRODUCT} by Kauzway`, url: `${SITE_URL}/`, publisher: { '@id': `${SITE_URL}/#company` } },
    { '@type': 'SoftwareApplication', name: PRODUCT, url: `${SITE_URL}/`, description: ABOUT, applicationCategory: 'BusinessApplication', applicationSubCategory: 'Recruiting software', operatingSystem: 'Web', publisher: { '@id': `${SITE_URL}/#company` } },
  ],
};

const wrap = 'mx-auto max-w-6xl px-5 sm:px-8';
const heading = 'text-3xl font-extrabold tracking-[-0.02em]';

const PEOPLE = [
  ['Hiring managers', 'request a position, follow its approval, and see their applicants and interviews.'],
  ['Recruiters', 'run jobs, screening, messages and email campaigns, all from the same list of people.'],
  ['Approvers', 'get one clear question with the budget next to it, and a reminder before it is late.'],
  ['Interviewers', 'see when and whom they meet, and leave feedback where the decision is made.'],
];

/** What the server allows: see roles.guard.ts and the @Roles() marks in the backend. */
const CAN: [string, (keyof typeof ROLE)[]][] = [
  ['See jobs, candidates and reports', ['admin', 'recruiter', 'hiring_manager', 'viewer']],
  ['Give interview feedback and write messages', ['admin', 'recruiter', 'hiring_manager', 'viewer']],
  ['Decide on requests, when named as approver', ['admin', 'recruiter', 'hiring_manager', 'viewer']],
  ['Request headcount', ['admin', 'recruiter', 'hiring_manager']],
  ['Publish jobs, move applicants, send offers', ['admin', 'recruiter', 'hiring_manager']],
  ['Run email campaigns', ['admin', 'recruiter', 'hiring_manager']],
  ['Invite people and change approval rules', ['admin']],
  ['Read the audit log and delete personal data', ['admin']],
];

const SAFE = [
  ['Separate companies', 'Each company sees only its own jobs, people and messages. The server checks this on every request.'],
  ['Roles on every action', 'What someone may not do is refused by the server, not just hidden on the screen.'],
  ['Audit log', 'See who changed, exported or opened what, and when.'],
  ['Privacy requests', 'Candidates can download or delete their data themselves. Your team can do it for them too.'],
  ['Old records', `${PRODUCT} lists candidates nobody has touched for two years, so you can delete them.`],
  ['Confirmed addresses', 'New accounts prove that the email address is theirs with a one-time code.'],
];

const QUESTIONS = [
  ['What do we need to get started?', 'An email address. Create your company, invite your team and publish a job. Departments, budgets and approval rules can follow when you need them.'],
  ['Do candidates need an account to apply?', 'No. They open the job, add their resume and send it. An account is only for following the application, answering an offer and reading messages.'],
  [`Does ${PRODUCT} post to LinkedIn or Indeed?`, `${PRODUCT} prepares a job list in the format each of them reads, but both decide themselves whom they accept, so you apply there first. Boards such as Adzuna, Jooble and Talent.com read your jobs once you register the list with them. Applications that a board sends to your mailbox are added to the job by themselves.`],
  ['Does a computer decide who gets rejected?', `No. ${PRODUCT} compares resumes with the job and suggests an order. People on your team move applicants forward or turn them down.`],
  ['Does it work without AI?', 'Yes. Without an AI key, resumes are read by fixed rules, matching compares skills and search compares words. With one, all three also understand meaning. The app tells you which one was used.'],
  ['Which calendars and meeting tools does it work with?', 'Google Calendar with Google Meet, and Zoom. For anything else, paste the meeting link or enter an address.'],
  ['Can we bring the candidates we already have?', 'Yes. Import a list as a CSV file, or add a whole folder of resumes at once, scans included. You can export your candidates at any time, too.'],
  ['Do we have to use requests and approvals?', 'No. You can publish a job directly and add approvals when your company needs them.'],
];

export default function LandingPage() {
  return (
    <div data-site>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(SCHEMA) }} />
      <Hero />

      <section id="how" className="bg-mist py-20 lg:pt-28 lg:pb-16">
        <div className={wrap}>
          <h2 className={cn(heading, 'max-w-xl')}>Follow one hire from start to end</h2>
          <p className="mt-4 mb-16 max-w-lg text-lg text-slate lg:mb-0">Fernhill, an example company, needs a product designer. Six steps later, Jonas has the job.</p>
          <Story />
        </div>
      </section>

      <section id="search" className={cn(wrap, 'py-24 lg:py-32')}><Finder /></section>

      <section id="features" className="border-t border-line">
        <div className={cn(wrap, 'py-24 lg:py-32')}>
          <h2 className={cn(heading, 'max-w-2xl')}>Everything a hire needs, already connected</h2>
          <p className="mt-4 mb-12 max-w-2xl text-lg text-slate">No separate tools for approvals, applications and email. What happens in one place is known in all the others.</p>
          <Features />
        </div>
      </section>

      <section id="candidates" className="bg-deep text-white">
        <div className={cn(wrap, 'py-24 lg:py-32')}>
          <div className="mb-14 flex flex-wrap items-end justify-between gap-x-12 gap-y-7">
            <div className="max-w-2xl">
              <h2 className={heading}>Candidates always know where they stand</h2>
              <p className="mt-5 text-lg text-mint">Good people have other options, and silence sends them there. With {PRODUCT}, everyone who applies gets their own pages at your company.</p>
            </div>
            <ButtonLink look="secondary" size="lg" href="/portal/login">Follow my application</ButtonLink>
          </div>
          <CandidateTour />
        </div>
      </section>

      <section id="analytics" className={cn(wrap, 'py-24 lg:py-32')}>
        <div className="max-w-2xl">
          <h2 className={heading}>See what brings hires, not just applications</h2>
          <p className="mt-4 text-lg text-slate">The busiest source is often not the best one. Analytics follows every applicant from where they found you to where they ended up.</p>
        </div>
        <Numbers />
      </section>

      <section id="roles" className="border-t border-line">
        <div className={cn(wrap, 'py-24 lg:py-32')}>
          <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <h2 className={cn(heading, 'max-w-sm')}>Everyone sees the part that is theirs</h2>
            <ul className="grid gap-6">
              {PEOPLE.map(([who, what]) => <li key={who} className="max-w-xl text-lg text-slate"><strong className="font-semibold text-ink">{who}</strong> {what}</li>)}
            </ul>
          </div>
          <div className="relative mt-16">
            <table className="w-full table-fixed text-left sm:text-base" aria-label="What each role can do">
              <thead><tr className="border-b border-line-strong/50"><th scope="col" className="pb-3"><span className="sr-only">Action</span></th>{Object.values(ROLE).map((r) => <th key={r.label} scope="col" className="w-[17%] pb-3 text-center align-bottom text-xs font-semibold sm:w-[15%] sm:text-sm">{r.label}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {CAN.map(([action, roles]) => (
                  <tr key={action}><th scope="row" className="py-3.5 pr-4 font-medium">{action}</th>{(Object.keys(ROLE) as (keyof typeof ROLE)[]).map((r) => <td key={r} className="text-center">{roles.includes(r) ? <Check role="img" aria-label="Yes" className="mx-auto size-5 text-forest" strokeWidth={3} /> : <Minus role="img" aria-label="No" className="mx-auto size-5 text-line-strong" />}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="privacy" className="bg-mist">
        <div className={cn(wrap, 'py-24 lg:py-28')}>
          <h2 className={cn(heading, 'max-w-xl')}>Careful with people’s data</h2>
          <dl className="mt-12 grid gap-x-14 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {SAFE.map(([name, text]) => <div key={name}><dt className="font-display text-xl font-bold">{name}</dt><dd className="mt-2 max-w-md text-base text-slate">{text}</dd></div>)}
          </dl>
        </div>
      </section>

      <section id="questions" className={cn(wrap, 'grid gap-x-16 gap-y-10 py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-32')}>
        <h2 className={heading}>Questions</h2>
        <div className="answers divide-y divide-line border-y border-line">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="flex list-none items-center justify-between gap-6 py-5 text-lg font-semibold hover:text-forest [&::-webkit-details-marker]:hidden">
                {question}<Plus className="size-5 shrink-0 text-forest transition-transform group-open:rotate-45" aria-hidden />
              </summary>
              <p className="max-w-prose pb-6 text-base text-slate">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="bg-deep pt-24 text-white lg:pt-32">
        <div className={cn(wrap, 'flex flex-wrap items-end justify-between gap-x-12 gap-y-8')}>
          <div>
            <h2 className="max-w-2xl text-[clamp(2.4rem,5.4vw,3.8rem)] leading-[1.04] font-black tracking-[-0.03em]">Start with the next person you need</h2>
            <p className="mt-5 max-w-lg text-lg text-mint">Set up your company, invite your team and publish your first job today.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ButtonLink size="lg" look="secondary" href="/register">Create a company account</ButtonLink>
            <ButtonLink size="lg" look="quiet" href="/login" className="text-white hover:bg-forest-dark">Sign in</ButtonLink>
          </div>
        </div>
      </section>
    </div>
  );
}
