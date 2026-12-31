import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/company';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', disallow: ['/dashboard', '/portal', '/onboarding', '/oauth'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
