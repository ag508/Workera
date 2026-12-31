import type { Metadata } from 'next';
import { Legal } from '@/components/shell/legal';
import { COMPANY, COMPANY_LINE, PRODUCT } from '@/lib/company';

export const metadata: Metadata = { title: "Privacy Policy", description: `Which personal data ${PRODUCT} uses, why, and how to have it deleted.` };

export default function PrivacyPage() {
  return (
    <Legal
      title="Privacy Policy"
      sections={[
        [
          "1. Information We Collect",
          [
            "We collect information you provide directly to us, including your name, email address, phone number, resume data, and any other information you choose to provide. We also automatically collect certain information when you use our Services, including your IP address, browser type, and usage data."
          ]
        ],
        [
          "2. How We Use Your Information",
          [
            "We use the information we collect to provide, maintain, and improve our Services, to process applications and match candidates with job opportunities, to communicate with you about our Services, and to comply with legal obligations."
          ]
        ],
        [
          "3. Information Sharing",
          [
            "We do not sell your personal information. We may share your information with employers when you apply for jobs, with service providers who assist in our operations, and when required by law or to protect our rights and the rights of others."
          ]
        ],
        [
          "4. Google Calendar",
          [
            `A company that uses ${PRODUCT} can connect a Google account. ${PRODUCT} then creates, changes and removes the calendar events of the interviews it schedules, including their Google Meet links. When the account is connected, ${PRODUCT} reads the calendar's name to show which account it is. It does not use other events.`,
            `Google's access keys are stored encrypted, are used only for this purpose, and are deleted when the company disconnects Google in ${PRODUCT}'s settings. We do not sell data received from Google, use it for advertising, or use it to train AI models.`,
            `${PRODUCT}'s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.`
          ]
        ],
        [
          "5. Data Security",
          [
            "We implement appropriate technical and organizational measures to protect your personal information against unauthorized access, alteration, disclosure, or destruction. This includes encryption, secure server infrastructure, and regular security assessments."
          ]
        ],
        [
          "6. Your Rights",
          [
            `You have the right to access, correct, or delete your personal information. You may also request data portability or object to certain processing activities. To exercise these rights, please contact us at ${COMPANY.email}.`
          ]
        ],
        [
          "7. Contact Us",
          [
            `${PRODUCT} is run by the company below. If you have any questions about this Privacy Policy, please contact us:`,
            COMPANY_LINE,
            `Email: ${COMPANY.email}`,
            `Phone: ${COMPANY.phone}`
          ]
        ]
      ]}
    />
  );
}
