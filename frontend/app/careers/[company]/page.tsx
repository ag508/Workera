import type { Metadata } from 'next';
import Link from 'next/link';
import { CareersFrame } from '@/components/shell/careers-frame';
import { Button } from '@/components/ui/button';
import { Empty } from '@/components/ui/display';
import { Input } from '@/components/ui/form';
import { site } from '@/lib/api/portal';
import { jobFacts, orNotFound } from '@/lib/careers';
import { formatSalary, plural } from '@/lib/format';

interface Props { params: Promise<{ company: string }>; searchParams: Promise<{ keywords?: string; location?: string; source?: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const company = await orNotFound(site.company((await params).company));
  return { title: { absolute: `Jobs at ${company.name}` }, description: company.tagline || `Open positions at ${company.name}`, openGraph: { type: 'website', siteName: company.name, url: './' } };
}

export default async function CareersPage({ params, searchParams }: Props) {
  const { keywords, location, source } = await searchParams;
  const company = await orNotFound(site.company((await params).company));
  const { jobs, total } = await site.jobs(company.id, { keywords, location });
  const teams = [...new Set(jobs.map((j) => j.department || ''))].sort((a, b) => (a && b ? a.localeCompare(b) : a ? -1 : 1));
  const suffix = source ? `?source=${encodeURIComponent(source)}` : '';

  return (
    <CareersFrame company={company}>
      <h1 className="max-w-3xl text-3xl font-black tracking-[-0.025em] sm:text-4xl">{company.tagline || `Work at ${company.name}`}</h1>
      <form className="mt-10 grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]" role="search">
        {source && <input type="hidden" name="source" value={source} />}
        <Input label="Job or skill" name="keywords" type="search" required={false} defaultValue={keywords} />
        <Input label="Place" name="location" type="search" required={false} defaultValue={location} />
        <Button type="submit">Search</Button>
      </form>
      <p className="mt-8 text-slate" role="status">{plural(total, 'open job')}{(keywords || location) && ' for this search'}</p>
      {jobs.length ? (
        <div className="mt-6 grid gap-10">
          {teams.map((team) => (
            <section key={team} className="grid gap-x-8 gap-y-1 md:grid-cols-[12rem_minmax(0,1fr)]">
              <h2 className="text-lg md:pt-4">{team || 'More jobs'}</h2>
              <ul className="divide-y divide-line border-y border-line">
                {jobs.filter((j) => (j.department || '') === team).map((job) => (
                  <li key={job.id}>
                    <Link href={`/careers/${company.slug}/jobs/${job.id}${suffix}`} className="group flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
                      <span><span className="text-base font-semibold group-hover:text-forest group-hover:underline">{job.title}</span><span className="block text-slate">{jobFacts(job).join(', ')}</span></span>
                      <span className="text-slate">{formatSalary(job)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : <div className="mt-6"><Empty title={keywords || location ? 'No job matches this search' : 'There is no open job right now'}>{keywords || location ? <Link className="font-semibold text-forest hover:underline" href={`/careers/${company.slug}`}>Show all open jobs</Link> : 'Come back soon.'}</Empty></div>}
    </CareersFrame>
  );
}
