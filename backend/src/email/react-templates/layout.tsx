import * as React from 'react';
import { Body, Button, Container, Head, Html, Img, Link, Preview, Section, Text } from '@react-email/components';
import { PRODUCT } from '../../common/brand';

/**
 * The parts every email is made of, in the colors of frontend/app/globals.css.
 * Mail programs know neither its fonts nor modern layout, so this uses system
 * fonts and tables. Look at all emails with `npm run preview:emails`.
 */
const COLOR = {
  green: '#21c47b',
  forest: '#0a7a47',
  tint: '#e5f7ee',
  ink: '#1b2126',
  slate: '#586169',
  line: '#dde1e5',
  mist: '#f1f3f5',
  white: '#ffffff',
};
const FONT = "'Red Hat Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Who an email comes from: the hiring company, or Workeon itself. */
export interface Brand {
  name: string;
  logoUrl?: string | null;
}
export const PLATFORM: Brand = { name: PRODUCT };

const site = () => process.env.FRONTEND_URL || 'http://localhost:3000';
/** Nobody else can load pictures from a computer at home. */
const isPublic = () => /^https:/.test(site()) && !/\/\/(localhost|127\.|192\.168\.|10\.)/.test(site());

function Masthead({ brand }: { brand: Brand }) {
  const own = brand === PLATFORM;
  const logo = own ? isPublic() && `${site()}/email/mark.png` : brand.logoUrl;
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0} style={{ marginBottom: 20 }}>
      <tbody>
        <tr>
          {logo && (
            <td style={{ verticalAlign: 'middle', paddingRight: 10 }}>
              <Img src={logo} alt="" height={own ? 28 : 36} style={{ display: 'block', border: 0, maxWidth: 160 }} />
            </td>
          )}
          <td style={{ verticalAlign: 'middle', fontFamily: FONT, fontSize: 19, lineHeight: '28px', fontWeight: 700, color: COLOR.ink }}>
            {brand.name}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

const small = { fontFamily: FONT, fontSize: 13, lineHeight: '20px', color: COLOR.slate, margin: '0 0 6px' };
const quiet = { color: COLOR.slate, textDecoration: 'underline' };

export function Sheet({ brand, preview, footnote, unsubscribeUrl, answerLine, children }: {
  brand: Brand;
  /** What the inbox shows after the subject. */
  preview: string;
  footnote?: string;
  unsubscribeUrl?: string;
  /** Marks where the text of an answer ends. It has to come before everything else. */
  answerLine?: string;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Body style={{ backgroundColor: COLOR.mist, margin: 0, padding: 0, fontFamily: FONT, color: COLOR.ink }}>
        {answerLine && <div style={{ ...small, fontSize: 12, textAlign: 'center', padding: '8px 16px 0', margin: 0 }}>{answerLine}</div>}
        <Preview>{preview}</Preview>
        <Container style={{ maxWidth: 580, margin: '0 auto', padding: '32px 16px' }}>
          <Masthead brand={brand} />
          <Section style={{ backgroundColor: COLOR.white, borderRadius: 14 }}>
            <Section style={{ padding: '32px 32px 24px' }}>{children}</Section>
          </Section>
          <Section style={{ padding: '20px 4px 0' }}>
            {footnote && <Text style={small}>{footnote}</Text>}
            <Text style={small}>
              {brand === PLATFORM ? `${PRODUCT}, hiring in one place.` : `${brand.name} sent this email with ${PRODUCT}.`}{' '}
              <Link href={`${site()}/privacy`} style={quiet}>Privacy</Link>
              {unsubscribeUrl && <> <Link href={unsubscribeUrl} style={quiet}>Unsubscribe</Link></>}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export const Title = ({ children }: { children: React.ReactNode }) => (
  <Text style={{ fontFamily: FONT, fontSize: 26, lineHeight: '33px', fontWeight: 700, color: COLOR.ink, margin: '0 0 16px' }}>{children}</Text>
);

export const P = ({ children, soft }: { children: React.ReactNode; soft?: boolean }) => (
  <Text style={{ fontFamily: FONT, fontSize: soft ? 14 : 16, lineHeight: soft ? '22px' : '25px', color: soft ? COLOR.slate : COLOR.ink, margin: '0 0 16px' }}>{children}</Text>
);

export const Action = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Section style={{ padding: '4px 0 20px' }}>
    <Button href={href} style={{ backgroundColor: COLOR.forest, color: COLOR.white, fontFamily: FONT, fontSize: 16, lineHeight: '24px', fontWeight: 600, padding: '11px 22px', borderRadius: 8, textDecoration: 'none' }}>
      {children}
    </Button>
  </Section>
);

/** Values that are missing leave their line out. */
export function Facts({ rows }: { rows: [string, string | undefined][] }) {
  const cell = { fontFamily: FONT, fontSize: 15, lineHeight: '22px', padding: '10px 0', borderTop: `1px solid ${COLOR.line}`, verticalAlign: 'top' as const };
  return (
    <table className="facts" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ margin: '4px 0 22px', borderBottom: `1px solid ${COLOR.line}` }}>
      <tbody>
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <tr key={label}>
            <td width={112} style={{ ...cell, color: COLOR.slate, paddingRight: 12 }}>{label}</td>
            <td style={{ ...cell, color: COLOR.ink, fontWeight: 600 }}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The one thing to remember: a time, or a code. */
export const Highlight = ({ main, more, code }: { main: string; more?: string; code?: boolean }) => (
  <Section style={{ backgroundColor: COLOR.tint, borderRadius: 8, padding: '16px 20px', margin: '4px 0 20px' }}>
    <Text style={{ fontFamily: FONT, fontSize: code ? 32 : 19, lineHeight: code ? '40px' : '27px', letterSpacing: code ? '6px' : 0, fontWeight: 700, color: COLOR.ink, margin: 0 }}>{main}</Text>
    {more && <Text style={{ fontFamily: FONT, fontSize: 16, lineHeight: '24px', color: COLOR.ink, margin: 0 }}>{more}</Text>}
  </Section>
);

/** How far an application has come. */
export const Progress = ({ step, of, label }: { step: number; of: number; label: string }) => (
  <Section style={{ margin: '4px 0 20px' }}>
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} data-skip-in-text="true" style={{ tableLayout: 'fixed' }}>
      <tbody>
        <tr>
          {Array.from({ length: of }, (_, i) => (
            <td key={i} width={`${100 / of}%`} style={{ padding: '0 2px' }}>
              <div style={{ height: 8, lineHeight: '8px', fontSize: 1, borderRadius: 4, backgroundColor: i < step - 1 ? COLOR.forest : i === step - 1 ? COLOR.green : COLOR.line }}>&nbsp;</div>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
    <Text style={{ ...small, fontSize: 14, margin: '8px 0 0' }}>
      <strong style={{ color: COLOR.ink }}>{label}</strong>, step {step} of {of}
    </Text>
  </Section>
);

/** What a person wrote, with their line breaks. */
export const Quote = ({ children }: { children: string }) => (
  <Section style={{ borderLeft: `3px solid ${COLOR.green}`, padding: '2px 0 2px 16px', margin: '4px 0 22px' }}>
    <Text style={{ fontFamily: FONT, fontSize: 16, lineHeight: '25px', color: COLOR.ink, margin: 0 }}><Lines text={children} /></Text>
  </Section>
);

export const Lines = ({ text }: { text: string }) => (
  <>
    {text.split('\n').map((line, i) => (
      <React.Fragment key={i}>{i > 0 && <br />}{line}</React.Fragment>
    ))}
  </>
);
