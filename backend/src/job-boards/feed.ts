import { Job } from '../database/entities/job.entity';
import { countryName, readPlace } from './place';
import { PRODUCT } from '../common/brand';

const JOB_TYPES: Record<string, string> = {
  full_time: 'fulltime',
  part_time: 'parttime',
  contract: 'contract',
  intern: 'internship',
  temporary: 'temporary',
};

const cdata = (value: unknown) => `<![CDATA[${String(value).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
const element = (name: string, value: unknown) => (value ? `<${name}>${cdata(value)}</${name}>` : '');
const group = (name: string, ...children: string[]) => `<${name}>${children.join('')}</${name}>`;
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Descriptions are written as plain text; boards show HTML. */
export const asHtml = (text: string) =>
  (text || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`)
    .join('');

export const isRemote = (job: Job) => /remote/i.test(job.workModel || '');

export function salaryText({ salary, salaryMin, salaryMax, currency }: Job): string {
  if (salary) return salary;
  const range = [salaryMin, salaryMax].filter(Boolean).join(' - ');
  return range && `${range} ${currency || ''} per year`.replace(/ +/g, ' ');
}

export interface FeedInput {
  company: string;
  /** Address of the company's careers page. */
  site: string;
  /** Marks the applications that come through this feed. */
  source: string;
  country?: string;
  /** Where Talent.com may send applications. */
  applyUrl?: string;
  /** LinkedIn's number for the company page. */
  companyId?: string;
  jobs: Job[];
}

const link = ({ site, source }: FeedInput, job: Job) =>
  `${site}/jobs/${job.id}?source=${encodeURIComponent(source)}`;

/** The XML that Indeed introduced and most job boards import by address. */
export function commonFeed(input: FeedInput): string {
  const { company, site, source, country, applyUrl, jobs } = input;
  const items = jobs.map((job) => {
    const place = readPlace(job.location, country);
    const posted = job.postedAt || job.createdAt;
    const experience = job.experienceMinYears ? `${job.experienceMinYears}+ years` : '';
    return group(
      'job',
      element('title', job.title),
      element('date', posted.toUTCString()),
      element('dateposted', posted.toISOString()),
      element('referencenumber', job.id),
      element('requisitionid', job.requisitionId || job.id),
      element('url', link(input, job)),
      element('company', company),
      element('sourcename', PRODUCT),
      element('city', place.city),
      element('state', place.state),
      element('country', place.country),
      element('description', asHtml(job.description)),
      source === 'talent'
        ? job.salaryMin || job.salaryMax
          ? group(
              'salary',
              element('salary_max', job.salaryMax),
              element('salary_min', job.salaryMin),
              element('salary_currency', job.currency),
              element('period', 'year'),
              element('type', 'BASE_SALARY'),
            )
          : ''
        : element('salary', salaryText(job)),
      element('jobtype', JOB_TYPES[job.employmentType]),
      element('category', job.department),
      element('experience', experience),
      element('remotetype', isRemote(job) && 'Fully remote'),
      element('isremote', isRemote(job) ? 'yes' : 'no'),
      source === 'talent' && applyUrl
        ? group('talent-apply-data', element('talent-apply-posturl', applyUrl))
        : '',
    );
  });
  return document(company, site, items);
}

const LINKEDIN_TYPES: Record<string, string> = {
  full_time: 'FULL_TIME',
  part_time: 'PART_TIME',
  contract: 'CONTRACT',
  intern: 'INTERNSHIP',
  temporary: 'TEMPORARY',
};

/** LinkedIn's own field names: learn.microsoft.com/linkedin/talent/job-postings/xml-feeds */
export function linkedInFeed(input: FeedInput): string {
  const { company, site, country, companyId, jobs } = input;
  const items = jobs.map((job) => {
    const place = readPlace(job.location, country);
    const where = [place.city, place.state, countryName(place.country)].filter(Boolean).join(', ');
    const model = /remote/i.test(job.workModel || '')
      ? 'Remote'
      : /hybrid/i.test(job.workModel || '')
        ? 'Hybrid'
        : 'On-site';
    return group(
      'job',
      element('partnerJobId', job.id),
      element('company', company),
      element('companyId', companyId),
      element('title', job.title),
      element('description', asHtml(job.description)),
      element('applyUrl', link(input, job)),
      element('location', where),
      element('workplaceTypes', model),
      element('jobtype', LINKEDIN_TYPES[job.employmentType]),
    );
  });
  return document(company, site, items);
}

const document = (company: string, site: string, items: string[]) =>
  [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<source>',
    element('publisher', company),
    element('publisherurl', site),
    `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    ...items,
    '</source>',
  ].join('\n');
