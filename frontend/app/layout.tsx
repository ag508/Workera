import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-text';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';
import { PRODUCT, SITE_URL } from '@/lib/company';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: PRODUCT, template: `%s | ${PRODUCT}` },
  description: 'Hiring from the headcount request to the signed offer, in one place.',
  // The same page also answers on other addresses and with ?source=. Search engines should count it once.
  alternates: { canonical: './' },
  openGraph: { type: 'website', siteName: PRODUCT, url: './' },
};
export const viewport: Viewport = { themeColor: '#f1f3f5' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
