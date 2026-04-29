import * as React from 'react';
import { Section, Text } from '@react-email/components';
import {
  WorkeraLayout,
  DisplayHeading,
  Eyebrow,
  Lede,
  BodyText,
  CtaButton,
  InfoCard,
  CodeBox,
  KeyValue,
  DividerRule,
} from './layout';

/**
 * Each export is a `{ Component, subject, variables }` descriptor.
 * Variables are string-template placeholders like `{{userName}}` that remain
 * verbatim in the rendered HTML so Resend (or the local fallback) substitutes
 * them at send time.
 */

// {{var}} literal — React swallows `{{...}}` if we write it plainly, so wrap.
const V = (name: string) => `{{${name}}}`;

// ---- OTP verification ---------------------------------------------------
export const OTP_VERIFICATION = {
  subject: `Your Workera verification code: ${V('otpCode')}`,
  variables: ['userName', 'otpCode', 'expiryMinutes'],
  Component: () => (
    <WorkeraLayout
      preview={`Your Workera verification code: ${V('otpCode')}`}
      footerNote="If you didn’t request this code, you can safely ignore this email."
    >
      <Eyebrow>Verify your email</Eyebrow>
      <DisplayHeading>Hi {V('userName')},</DisplayHeading>
      <Lede>
        Use the code below to finish signing in. It expires in {V('expiryMinutes')} minutes.
      </Lede>
      <CodeBox code={V('otpCode')} />
      <BodyText>
        Workera will never ask you for this code by phone or email. If someone asks, ignore the request.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- Email verification -------------------------------------------------
export const EMAIL_VERIFICATION = {
  subject: 'Verify your email address — Workera',
  variables: ['userName', 'verificationLink', 'expiryHours'],
  Component: () => (
    <WorkeraLayout
      preview="Verify your email to finish creating your Workera account"
      footerNote="Didn’t create an account? You can safely ignore this email."
    >
      <Eyebrow>One more step</Eyebrow>
      <DisplayHeading>Verify your email.</DisplayHeading>
      <Lede>Welcome to Workera, {V('userName')}. Please confirm your email address to activate your account.</Lede>
      <Section style={{ padding: '8px 0 16px' }}>
        <CtaButton href={V('verificationLink')}>Verify email address</CtaButton>
      </Section>
      <BodyText>This link expires in {V('expiryHours')} hours. If the button doesn’t work, paste this URL in your browser:</BodyText>
      <BodyText>{V('verificationLink')}</BodyText>
    </WorkeraLayout>
  ),
};

// ---- Welcome recruiter --------------------------------------------------
export const WELCOME_RECRUITER = {
  subject: 'Welcome to Workera — let’s transform your hiring',
  variables: ['userName', 'dashboardUrl'],
  Component: () => (
    <WorkeraLayout preview="Your Workera recruiter dashboard is ready">
      <Eyebrow>Recruiter</Eyebrow>
      <DisplayHeading>Welcome aboard, {V('userName')}.</DisplayHeading>
      <Lede>
        Your Workera dashboard is live. Create a requisition, post to twenty-plus job boards, and let our AI pipeline rank applicants in minutes.
      </Lede>
      <Section style={{ padding: '8px 0 16px' }}>
        <CtaButton href={V('dashboardUrl')}>Open dashboard</CtaButton>
      </Section>
      <DividerRule />
      <BodyText>
        What you can do right away:
      </BodyText>
      <BodyText>
        • Create a job requisition with AI-generated copy.
        <br />• Post a single job to LinkedIn, Indeed, Naukri, Monster and more.
        <br />• Let Workera shortlist applicants using NLP + RAG ranking.
        <br />• Schedule interviews with Zoom, Teams, or Webex in one click.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- Welcome candidate --------------------------------------------------
export const WELCOME_CANDIDATE = {
  subject: 'Welcome to Workera — your career journey starts here',
  variables: ['userName', 'portalUrl'],
  Component: () => (
    <WorkeraLayout preview="Your Workera candidate portal is ready">
      <Eyebrow>Candidate</Eyebrow>
      <DisplayHeading>Welcome, {V('userName')}.</DisplayHeading>
      <Lede>
        Your Workera profile is ready. Browse open roles, track applications, and let our AI match you to the right opportunities.
      </Lede>
      <Section style={{ padding: '8px 0 16px' }}>
        <CtaButton href={V('portalUrl')}>Go to portal</CtaButton>
      </Section>
      <BodyText>
        Upload your resume once and we’ll pre-fill every future application. Our AI parses experience, skills, and education so companies can find you faster.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- Application submitted ----------------------------------------------
export const APPLICATION_SUBMITTED = {
  subject: `Application received — ${V('jobTitle')} at ${V('companyName')}`,
  variables: ['candidateName', 'jobTitle', 'companyName', 'applicationUrl'],
  Component: () => (
    <WorkeraLayout preview="We received your application">
      <Eyebrow>Application received</Eyebrow>
      <DisplayHeading>Thanks, {V('candidateName')}.</DisplayHeading>
      <Lede>
        We have your application for <strong>{V('jobTitle')}</strong> at <strong>{V('companyName')}</strong>. Our team will review your profile and get back to you soon.
      </Lede>
      <InfoCard>
        <KeyValue label="Position" value={V('jobTitle')} />
        <KeyValue label="Company" value={V('companyName')} />
      </InfoCard>
      <Section style={{ padding: '8px 0' }}>
        <CtaButton href={V('applicationUrl')}>Track your application</CtaButton>
      </Section>
    </WorkeraLayout>
  ),
};

// ---- Application status update ------------------------------------------
export const APPLICATION_STATUS_UPDATE = {
  subject: `Update on your application — ${V('jobTitle')}`,
  variables: ['candidateName', 'jobTitle', 'companyName', 'status', 'message', 'applicationUrl'],
  Component: () => (
    <WorkeraLayout preview="An update on your application">
      <Eyebrow>Status update</Eyebrow>
      <DisplayHeading>Hi {V('candidateName')},</DisplayHeading>
      <Lede>
        We have an update on your application for <strong>{V('jobTitle')}</strong> at <strong>{V('companyName')}</strong>.
      </Lede>
      <InfoCard>
        <KeyValue label="Status" value={V('status')} />
      </InfoCard>
      <BodyText>{V('message')}</BodyText>
      <Section style={{ padding: '8px 0' }}>
        <CtaButton href={V('applicationUrl')}>View details</CtaButton>
      </Section>
    </WorkeraLayout>
  ),
};

// ---- Interview scheduled ------------------------------------------------
export const INTERVIEW_SCHEDULED = {
  subject: `Interview scheduled — ${V('jobTitle')} at ${V('companyName')}`,
  variables: [
    'candidateName',
    'jobTitle',
    'companyName',
    'interviewType',
    'interviewDate',
    'interviewTime',
    'interviewDuration',
    'meetingLink',
    'location',
    'interviewerName',
  ],
  Component: () => (
    <WorkeraLayout preview="Your interview is scheduled">
      <Eyebrow>Interview scheduled</Eyebrow>
      <DisplayHeading>You’re on the calendar, {V('candidateName')}.</DisplayHeading>
      <Lede>
        The <strong>{V('companyName')}</strong> team is excited to meet you about the <strong>{V('jobTitle')}</strong> role.
      </Lede>
      <InfoCard>
        <KeyValue label="Date" value={V('interviewDate')} />
        <KeyValue label="Time" value={V('interviewTime')} />
        <KeyValue label="Duration" value={`${V('interviewDuration')} minutes`} />
        <KeyValue label="Format" value={V('interviewType')} />
        <KeyValue label="Interviewer" value={V('interviewerName')} />
        <KeyValue label="Location" value={V('location')} />
      </InfoCard>
      <Section style={{ padding: '8px 0' }}>
        <CtaButton href={V('meetingLink')}>Join meeting</CtaButton>
      </Section>
      <BodyText>
        If you need to reschedule, reply to this email. We recommend joining 2–3 minutes early to check audio and video.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- Interview reminder -------------------------------------------------
export const INTERVIEW_REMINDER = {
  subject: `Reminder: interview tomorrow — ${V('jobTitle')}`,
  variables: [
    'candidateName',
    'jobTitle',
    'companyName',
    'interviewDate',
    'interviewTime',
    'meetingLink',
  ],
  Component: () => (
    <WorkeraLayout preview="Your Workera interview is tomorrow">
      <Eyebrow>Reminder</Eyebrow>
      <DisplayHeading>Ready for tomorrow, {V('candidateName')}?</DisplayHeading>
      <Lede>
        Your interview with <strong>{V('companyName')}</strong> for <strong>{V('jobTitle')}</strong> is coming up.
      </Lede>
      <InfoCard>
        <KeyValue label="Date" value={V('interviewDate')} />
        <KeyValue label="Time" value={V('interviewTime')} />
      </InfoCard>
      <Section style={{ padding: '8px 0' }}>
        <CtaButton href={V('meetingLink')}>Join meeting</CtaButton>
      </Section>
      <BodyText>
        A few quick tips: review the job description, prepare two or three questions for the team, and join a few minutes early.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- New message --------------------------------------------------------
export const NEW_MESSAGE = {
  subject: `New message from ${V('senderName')} — ${V('companyName')}`,
  variables: ['recipientName', 'senderName', 'companyName', 'sentAt', 'messagePreview', 'messageUrl'],
  Component: () => (
    <WorkeraLayout preview={`${V('senderName')} sent you a message on Workera`}>
      <Eyebrow>New message</Eyebrow>
      <DisplayHeading>Hi {V('recipientName')},</DisplayHeading>
      <Lede>
        <strong>{V('senderName')}</strong> from <strong>{V('companyName')}</strong> just sent you a message.
      </Lede>
      <InfoCard>
        <Text style={{ fontSize: 12, color: '#8A8A8A', margin: '0 0 6px 0', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {V('sentAt')}
        </Text>
        <Text style={{ fontSize: 15, lineHeight: '1.65', color: '#1A1A1A', margin: 0 }}>
          “{V('messagePreview')}”
        </Text>
      </InfoCard>
      <Section style={{ padding: '8px 0' }}>
        <CtaButton href={V('messageUrl')}>Read message</CtaButton>
      </Section>
    </WorkeraLayout>
  ),
};

// ---- Password reset -----------------------------------------------------
export const PASSWORD_RESET = {
  subject: 'Reset your Workera password',
  variables: ['userName', 'resetLink', 'expiryHours'],
  Component: () => (
    <WorkeraLayout
      preview="Reset your Workera password"
      footerNote="If you didn’t ask to reset your password, you can safely ignore this email — your account is still secure."
    >
      <Eyebrow>Security</Eyebrow>
      <DisplayHeading>Reset your password.</DisplayHeading>
      <Lede>Hi {V('userName')}, tap the button below to choose a new password.</Lede>
      <Section style={{ padding: '8px 0 16px' }}>
        <CtaButton href={V('resetLink')}>Reset password</CtaButton>
      </Section>
      <BodyText>
        This link expires in {V('expiryHours')} hours. For your security, never share this email with anyone.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- Offer letter -------------------------------------------------------
export const OFFER_LETTER = {
  subject: `Congratulations — job offer from ${V('companyName')}`,
  variables: [
    'candidateName',
    'jobTitle',
    'companyName',
    'startDate',
    'salary',
    'offerUrl',
    'expiryDate',
  ],
  Component: () => (
    <WorkeraLayout preview={`You have an offer from ${V('companyName')}`}>
      <Eyebrow>Offer extended</Eyebrow>
      <DisplayHeading>Congratulations, {V('candidateName')}.</DisplayHeading>
      <Lede>
        We are delighted to offer you the role of <strong>{V('jobTitle')}</strong> at <strong>{V('companyName')}</strong>. We think you will do great work here.
      </Lede>
      <InfoCard>
        <KeyValue label="Role" value={V('jobTitle')} />
        <KeyValue label="Start date" value={V('startDate')} />
        <KeyValue label="Compensation" value={V('salary')} />
        <KeyValue label="Respond by" value={V('expiryDate')} />
      </InfoCard>
      <Section style={{ padding: '8px 0' }}>
        <CtaButton href={V('offerUrl')}>Review & sign offer</CtaButton>
      </Section>
      <BodyText>
        Take your time to read the full details in the portal. If anything needs clarifying, reply to this email and we will walk you through it.
      </BodyText>
    </WorkeraLayout>
  ),
};

// ---- Registry -----------------------------------------------------------

export const REACT_EMAIL_TEMPLATES = {
  OTP_VERIFICATION,
  EMAIL_VERIFICATION,
  WELCOME_RECRUITER,
  WELCOME_CANDIDATE,
  APPLICATION_SUBMITTED,
  APPLICATION_STATUS_UPDATE,
  INTERVIEW_SCHEDULED,
  INTERVIEW_REMINDER,
  NEW_MESSAGE,
  PASSWORD_RESET,
  OFFER_LETTER,
};

export type ReactTemplateId = keyof typeof REACT_EMAIL_TEMPLATES;
