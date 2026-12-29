import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-text';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: { default: 'Workera', template: '%s | Workera' },
  description: 'Hiring from the headcount request to the signed offer, in one place.',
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
