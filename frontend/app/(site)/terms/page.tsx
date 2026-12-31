import type { Metadata } from 'next';
import { Legal } from '@/components/shell/legal';
import { COMPANY, COMPANY_LINE, PRODUCT } from '@/lib/company';

export const metadata: Metadata = { title: "Terms of Service", description: `The rules for using ${PRODUCT}.` };

export default function TermsPage() {
  return (
    <Legal
      title="Terms of Service"
      sections={[
        [
          "1. Acceptance of Terms",
          [
            `By accessing or using ${PRODUCT}'s services, you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use our services.`
          ]
        ],
        [
          "2. Description of Service",
          [
            `${PRODUCT} provides an AI-powered recruitment platform that connects employers with job seekers. Our services include job posting, candidate matching, resume parsing, and applicant tracking.`
          ]
        ],
        [
          "3. User Accounts",
          [
            "You are responsible for maintaining the confidentiality of your account credentials and for all activities that occur under your account. You must provide accurate and complete information when creating an account."
          ]
        ],
        [
          "4. Acceptable Use",
          [
            "You agree not to use our services for any unlawful purpose, to post false or misleading content, to discriminate against any candidate or employer, or to interfere with the proper functioning of our platform."
          ]
        ],
        [
          "5. Intellectual Property",
          [
            `All content and materials on ${PRODUCT}, including text, graphics, logos, and software, are the property of ${PRODUCT} or its licensors and are protected by intellectual property laws.`
          ]
        ],
        [
          "6. Limitation of Liability",
          [
            `${PRODUCT} shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising out of or relating to your use of our services. Our total liability shall not exceed the amount you paid for our services in the past twelve months.`
          ]
        ],
        [
          "7. Termination",
          [
            "We may terminate or suspend your account at any time for any reason, including breach of these Terms. Upon termination, your right to use our services will immediately cease."
          ]
        ],
        [
          "8. Contact Us",
          [
            `${PRODUCT} is run by the company below. If you have any questions about these Terms, please contact us:`,
            COMPANY_LINE,
            `Email: ${COMPANY.email}`,
            `Phone: ${COMPANY.phone}`
          ]
        ]
      ]}
    />
  );
}
