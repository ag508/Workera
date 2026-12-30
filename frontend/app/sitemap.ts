import type { MetadataRoute } from 'next';
import { site } from '@/lib/api/portal';

export const dynamic = 'force-dynamic';

const origin = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/** Search engines find every open job here. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const jobs = await site.sitemap();
  const companies = [...new Set(jobs.map((j) => j.company))];
  return [
    { url: origin },
    { url: `${origin}/contact` },
    ...companies.map((c) => ({ url: `${origin}/careers/${encodeURIComponent(c)}` })),
    ...jobs.map((j) => ({ url: `${origin}/careers/${encodeURIComponent(j.company)}/jobs/${j.id}`, lastModified: j.changed })),
  ];
}
