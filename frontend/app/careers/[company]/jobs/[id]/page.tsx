import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SaveJob } from '@/components/domain/save-job';
import { CareersFrame } from '@/components/shell/careers-frame';
import { ButtonLink } from '@/components/ui/button';
import { Facts, PageHeader, Prose, Section, Tags } from '@/components/ui/display';
import { site } from '@/lib/api/portal';
import { applyHref, jobFacts, orNotFound } from '@/lib/careers';
import { formatDay, formatSalary } from '@/lib/format';

interface Props { params: Promise<{ company: string; id: string }>; searchParams: Promise<{ source?: string }> }

async function load(params: Props['params']) {
  const { company: slug, id } = await params;
  const [company, job] = await Promise.all([orNotFound(site.company(slug)), orNotFound(site.job(id))]);
  // A job must not appear under another company's name.
  if ((job as { tenantId?: string }).tenantId && (job as { tenantId?: string }).tenantId !== company.id) notFound();
  return { company, job };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { company, job } = await load(params);
  return { title: { absolute: `${job.title} at ${company.name}` }, description: job.description.replace(/\s+/g, ' ').slice(0, 160), openGraph: { type: 'website', siteName: company.name, url: './' } };
}

const SCHEMA_TYPE = { full_time: 'FULL_TIME', part_time: 'PART_TIME', contract: 'CONTRACTOR', intern: 'INTERN', temporary: 'TEMPORARY' };

export default async function PublicJobPage({ params, searchParams }: Props) {
  const { company, job } = await load(params);
  const { source } = await searchParams;
  const apply = <ButtonLink size="lg" href={applyHref(company.slug, job.id, source)}>Apply for this job</ButtonLink>;
  // Search engines list jobs from this.
  const remote = job.workModel?.toLowerCase() === 'remote';
  const { city, state, country } = job.place;
  const schema = {
    '@context': 'https://schema.org', '@type': 'JobPosting', title: job.title, description: job.description.split(/\n{2,}/).map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>`).join(''), identifier: { '@type': 'PropertyValue', name: company.name, value: job.id }, directApply: true, datePosted: job.postedAt || job.createdAt,
    employmentType: job.employmentType && SCHEMA_TYPE[job.employmentType], hiringOrganization: { '@type': 'Organization', name: company.name, logo: company.logoUrl || undefined },
    jobLocation: city || country ? { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: city, addressRegion: state, addressCountry: country } } : undefined,
    jobLocationType: remote ? 'TELECOMMUTE' : undefined,
    applicantLocationRequirements: remote && country ? { '@type': 'Country', name: country } : undefined,
    baseSalary: job.salaryMin ? { '@type': 'MonetaryAmount', currency: job.currency || 'USD', value: { '@type': 'QuantitativeValue', minValue: job.salaryMin, maxValue: job.salaryMax || undefined, unitText: 'YEAR' } } : undefined,
  };
  return (
    <CareersFrame company={company}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
      <PageHeader tab={false} back={{ href: `/careers/${company.slug}`, label: 'All jobs' }} title={job.title} note={<span className="text-base">{jobFacts(job).join(', ')}</span>}><SaveJob jobId={job.id} tenantId={company.id} />{apply}</PageHeader>
      <div className="grid gap-x-14 gap-y-10 md:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-8">
          <Prose>{job.description}</Prose>
          {!!job.requirements?.length && <Section title="What you bring"><ul className="grid max-w-[68ch] list-disc gap-1 pl-5 text-base marker:text-green">{job.requirements.map((r, i) => <li key={i}>{r}</li>)}</ul></Section>}
          <div className="mt-2">{apply}</div>
        </div>
        <Facts className="content-start sm:grid-cols-1" items={[
          ['Salary', formatSalary(job)], ['Team', job.department],
          ['Experience', job.experienceMinYears ? `${job.experienceMinYears}${job.experienceMaxYears ? ` to ${job.experienceMaxYears}` : ' or more'} years` : null],
          ['Skills', job.skills?.length ? <Tags values={job.skills} /> : null], ['Published', job.postedAt && formatDay(job.postedAt)],
        ]} />
      </div>
    </CareersFrame>
  );
}
