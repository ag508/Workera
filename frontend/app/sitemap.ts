import type { MetadataRoute } from 'next';
import { site } from '@/lib/api/portal';
import { SITE_URL } from '@/lib/company';

export const dynamic = 'force-dynamic';

/** Search engines find every open job here. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const jobs = await site.sitemap();
  const companies = [...new Set(jobs.map((j) => j.company))];
  return [
    ...['', '/register', '/contact', '/privacy', '/terms'].map((path) => ({ url: `${SITE_URL}${path}` })),
    ...companies.map((c) => ({ url: `${SITE_URL}/careers/${encodeURIComponent(c)}` })),
    ...jobs.map((j) => ({ url: `${SITE_URL}/careers/${encodeURIComponent(j.company)}/jobs/${j.id}`, lastModified: j.changed })),
  ];
}
