import { Mail, MapPin, Phone } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { COMPANY, PRODUCT } from '@/lib/company';

export const metadata: Metadata = {
  title: 'Contact us',
  description: `Write to, call or visit ${COMPANY.name}, the company behind ${PRODUCT}.`,
};

const LINK = 'font-semibold text-ink underline decoration-green decoration-2 underline-offset-4 hover:decoration-4';
const MAP = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(COMPANY.address.join(', '))}`;

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-12 pb-20 sm:px-8 lg:pt-16">
      <h1 className="text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">Contact us</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-slate">{PRODUCT} is made and run by {COMPANY.name}. Write or call us about the product, your company account or your data.</p>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
        <dl className="grid content-start gap-9">
          <Way icon={Mail} label="Email"><a href={`mailto:${COMPANY.email}`} className={LINK}>{COMPANY.email}</a></Way>
          <Way icon={Phone} label="Phone"><a href={`tel:${COMPANY.phone.replaceAll(' ', '')}`} className={LINK}>{COMPANY.phone}</a></Way>
          <Way icon={MapPin} label="Office">
            <address className="not-italic">
              <span className="font-semibold">{COMPANY.name}</span>
              {COMPANY.address.map((line) => <span key={line} className="block">{line}</span>)}
            </address>
            <a href={MAP} target="_blank" rel="noopener" className={`mt-3 inline-block text-base ${LINK}`}>Open in Google Maps</a>
          </Way>
        </dl>

        <section className="self-start bg-deep p-7 text-white sm:p-9">
          <h2 className="text-xl">Did you apply for a job?</h2>
          <p className="mt-3 text-base text-mint">The company that is hiring reads your application and decides, so ask it directly. In your candidate account you can see where your application stands and send the team a message.</p>
          <Link href="/portal/login" className="mt-5 inline-block font-semibold underline decoration-green decoration-2 underline-offset-4 hover:decoration-4 focus-visible:outline-mint">Follow my application</Link>
          <h2 className="mt-9 text-xl">More about {COMPANY.name}</h2>
          <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-base">
            <a href={COMPANY.website} className="font-semibold underline decoration-green decoration-2 underline-offset-4 hover:decoration-4 focus-visible:outline-mint">kauzway.com</a>
            <a href={COMPANY.linkedin} className="font-semibold underline decoration-green decoration-2 underline-offset-4 hover:decoration-4 focus-visible:outline-mint">LinkedIn</a>
          </p>
        </section>
      </div>
    </div>
  );
}

function Way({ icon: Icon, label, children }: { icon: typeof Mail; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-4">
      <Icon className="mt-1 size-5 text-green" aria-hidden />
      <dt className="text-base text-slate">{label}</dt>
      <dd className="col-start-2 mt-1 text-lg text-ink">{children}</dd>
    </div>
  );
}
