import * as React from 'react';
import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components';

/**
 * Workera email layout — inspired by the "Matte" template on demo.react.email.
 * Warm canvas, soft card shadow, serif display heading, sans-serif body,
 * single gradient CTA button. Every template in this folder uses this shell so
 * the brand reads consistently across OTP, welcome, application-status, etc.
 *
 * Children receive string placeholders like `{{userName}}` verbatim — Resend
 * substitutes them at send time.
 */

export const WORKERA_PALETTE = {
  canvas: '#F6F3EE', // warm off-white
  card: '#FFFFFF',
  stroke: '#E8E3DA',
  fg: '#1A1A1A',
  fg2: '#5B5B5B',
  muted: '#8A8A8A',
  brand: '#10B981',
  brandDark: '#047857',
  inverted: '#FFFFFF',
};

interface LayoutProps {
  preview: string;
  children: React.ReactNode;
  footerNote?: React.ReactNode;
  /** Absolute URL of the Workera logo; defaults to a public CDN copy. */
  logoUrl?: string;
}

// Public, working Workera icon logo (1:1 rounded square).
export const WORKERA_LOGO_URL =
  'https://raw.githubusercontent.com/ag508/Workera/main/frontend/public/images/brand/Workera_logo_icon.png';

export function WorkeraLayout({
  preview,
  children,
  footerNote,
  logoUrl = WORKERA_LOGO_URL,
}: LayoutProps) {
  return (
    <Html>
      <Head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: WORKERA_PALETTE.canvas,
          margin: 0,
          padding: 0,
          fontFamily:
            "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          color: WORKERA_PALETTE.fg,
        }}
      >
        <Container
          style={{
            maxWidth: '620px',
            margin: '0 auto',
            padding: '40px 16px 24px',
          }}
        >
          {/* Masthead — 1:1 rounded-square icon + wordmark, centered. */}
          <Section style={{ textAlign: 'center', paddingBottom: 28 }}>
            <table
              role="presentation"
              cellPadding={0}
              cellSpacing={0}
              border={0}
              align="center"
              style={{ margin: '0 auto', borderCollapse: 'collapse' }}
            >
              <tr>
                <td style={{ verticalAlign: 'middle', paddingRight: 12 }}>
                  <Img
                    src={logoUrl}
                    alt="Workera"
                    width={48}
                    height={48}
                    style={{
                      display: 'block',
                      border: 'none',
                      borderRadius: 12,
                    }}
                  />
                </td>
                <td style={{ verticalAlign: 'middle' }}>
                  <Text
                    style={{
                      margin: 0,
                      fontSize: 24,
                      fontWeight: 700,
                      letterSpacing: '-0.02em',
                      color: WORKERA_PALETTE.fg,
                      lineHeight: '1',
                    }}
                  >
                    Workera
                  </Text>
                </td>
              </tr>
            </table>
          </Section>

          {/* Card */}
          <Section
            style={{
              backgroundColor: WORKERA_PALETTE.card,
              border: `1px solid ${WORKERA_PALETTE.stroke}`,
              borderRadius: 12,
              overflow: 'hidden',
              boxShadow: '0 1px 2px rgba(26,26,26,0.04), 0 8px 24px rgba(26,26,26,0.04)',
            }}
          >
            <Section style={{ padding: '40px 40px 32px' }}>{children}</Section>
          </Section>

          {/* Footer */}
          <Section style={{ padding: '24px 8px 0', textAlign: 'center' }}>
            {footerNote && (
              <Text
                style={{
                  fontSize: 13,
                  color: WORKERA_PALETTE.muted,
                  margin: '0 0 12px 0',
                  lineHeight: '1.6',
                }}
              >
                {footerNote}
              </Text>
            )}
            <Text
              style={{
                fontSize: 12,
                color: WORKERA_PALETTE.muted,
                margin: '0 0 8px 0',
              }}
            >
              © {new Date().getFullYear()} Workera · Enterprise AI Recruitment
            </Text>
            <Text style={{ fontSize: 12, margin: 0 }}>
              <Link href="{{privacyUrl}}" style={{ color: WORKERA_PALETTE.muted, textDecoration: 'none' }}>
                Privacy
              </Link>
              <span style={{ color: WORKERA_PALETTE.stroke, padding: '0 8px' }}>·</span>
              <Link href="{{termsUrl}}" style={{ color: WORKERA_PALETTE.muted, textDecoration: 'none' }}>
                Terms
              </Link>
              <span style={{ color: WORKERA_PALETTE.stroke, padding: '0 8px' }}>·</span>
              <Link href="{{unsubscribeUrl}}" style={{ color: WORKERA_PALETTE.muted, textDecoration: 'none' }}>
                Unsubscribe
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

// ---- Shared primitives the per-template files compose ----

export function DisplayHeading({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        fontFamily:
          "'Fraunces', Georgia, 'Times New Roman', serif",
        fontSize: 40,
        fontWeight: 400,
        lineHeight: '1.1',
        color: WORKERA_PALETTE.fg,
        margin: '0 0 16px 0',
        letterSpacing: '-0.02em',
      }}
    >
      {children}
    </Text>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        fontSize: 12,
        fontWeight: 600,
        letterSpacing: '0.12em',
        textTransform: 'uppercase',
        color: WORKERA_PALETTE.brandDark,
        margin: '0 0 14px 0',
      }}
    >
      {children}
    </Text>
  );
}

export function Lede({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        fontSize: 16,
        lineHeight: '1.6',
        color: WORKERA_PALETTE.fg2,
        margin: '0 0 14px 0',
      }}
    >
      {children}
    </Text>
  );
}

export function BodyText({ children }: { children: React.ReactNode }) {
  return (
    <Text
      style={{
        fontSize: 15,
        lineHeight: '1.65',
        color: WORKERA_PALETTE.fg2,
        margin: '0 0 14px 0',
      }}
    >
      {children}
    </Text>
  );
}

export function CtaButton({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      href={href}
      style={{
        backgroundColor: WORKERA_PALETTE.brand,
        color: WORKERA_PALETTE.inverted,
        fontSize: 15,
        fontWeight: 600,
        padding: '14px 24px',
        borderRadius: 10,
        textDecoration: 'none',
        display: 'inline-block',
      }}
    >
      {children}
    </Button>
  );
}

export function InfoCard({ children }: { children: React.ReactNode }) {
  return (
    <Section
      style={{
        backgroundColor: WORKERA_PALETTE.canvas,
        borderRadius: 10,
        padding: '20px 24px',
        margin: '20px 0',
      }}
    >
      {children}
    </Section>
  );
}

export function CodeBox({ code }: { code: string }) {
  return (
    <Section
      style={{
        backgroundColor: WORKERA_PALETTE.canvas,
        borderRadius: 12,
        padding: '28px 20px',
        margin: '24px 0',
        textAlign: 'center',
      }}
    >
      <Text
        style={{
          fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: 38,
          fontWeight: 600,
          letterSpacing: '0.3em',
          color: WORKERA_PALETTE.fg,
          margin: 0,
        }}
      >
        {code}
      </Text>
    </Section>
  );
}

export function KeyValue({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Text style={{ margin: '0 0 8px 0', fontSize: 14, lineHeight: '1.5' }}>
      <span style={{ color: WORKERA_PALETTE.muted, display: 'inline-block', minWidth: 88 }}>
        {label}
      </span>
      <span style={{ color: WORKERA_PALETTE.fg, fontWeight: 500 }}>{value}</span>
    </Text>
  );
}

export function DividerRule() {
  return <Hr style={{ border: 'none', borderTop: `1px solid ${WORKERA_PALETTE.stroke}`, margin: '24px 0' }} />;
}
