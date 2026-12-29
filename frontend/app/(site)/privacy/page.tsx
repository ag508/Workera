import type { Metadata } from 'next';
import { Legal } from '@/components/shell/legal';

export const metadata: Metadata = { title: "Privacy Policy" };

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
          "4. Data Security",
          [
            "We implement appropriate technical and organizational measures to protect your personal information against unauthorized access, alteration, disclosure, or destruction. This includes encryption, secure server infrastructure, and regular security assessments."
          ]
        ],
        [
          "5. Your Rights",
          [
            "You have the right to access, correct, or delete your personal information. You may also request data portability or object to certain processing activities. To exercise these rights, please contact us at privacy@workera.ai."
          ]
        ],
        [
          "6. Contact Us",
          [
            "If you have any questions about this Privacy Policy, please contact us at:",
            "Email: privacy@workera.ai Address: Workera Inc., 123 Tech Street, San Francisco, CA 94105"
          ]
        ]
      ]}
    />
  );
}
