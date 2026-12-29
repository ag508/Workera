import * as React from 'react';
import { Section, Text } from '@react-email/components';
import {
  BodyText,
  CodeBox,
  CtaButton,
  DisplayHeading,
  Eyebrow,
  InfoCard,
  KeyValue,
  Lede,
  WorkeraLayout,
} from './layout';

/**
 * Every email with its own design. A template is a function of exactly the
 * values it shows, so a missing or misspelled one does not compile, and React
 * escapes what people typed. Optional values leave their line out.
 */
interface Email {
  subject: string;
  body: React.ReactElement;
}

const Facts = ({ rows }: { rows: [string, string | undefined][] }) => (
  <InfoCard>
    {rows
      .filter(([, value]) => value)
      .map(([label, value]) => <KeyValue key={label} label={label} value={value} />)}
  </InfoCard>
);

const Action = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Section style={{ padding: '8px 0 16px' }}>
    <CtaButton href={href}>{children}</CtaButton>
  </Section>
);

export const otp = (d: { userName: string; otpCode: string; expiryMinutes: number }): Email => ({
  subject: `Your Workera code: ${d.otpCode}`,
  body: (
    <WorkeraLayout
      preview={`Your Workera code: ${d.otpCode}`}
      footerNote="If you did not ask for this code, you can ignore this email."
    >
      <Eyebrow>Your code</Eyebrow>
      <DisplayHeading>Hi {d.userName},</DisplayHeading>
      <Lede>Enter this code to continue. It expires in {d.expiryMinutes} minutes.</Lede>
      <CodeBox code={d.otpCode} />
      <BodyText>Nobody from Workera will ever ask you for this code.</BodyText>
    </WorkeraLayout>
  ),
});

export const invitation = (d: {
  userName: string;
  inviterName: string;
  companyName: string;
  role: string;
  inviteUrl: string;
  resetUrl: string;
  days: number;
}): Email => ({
  subject: `${d.inviterName} invited you to ${d.companyName} on Workera`,
  body: (
    <WorkeraLayout preview={`Join ${d.companyName} on Workera`}>
      <Eyebrow>Invitation</Eyebrow>
      <DisplayHeading>Hi {d.userName},</DisplayHeading>
      <Lede>
        {d.inviterName} invited you to join <strong>{d.companyName}</strong> on Workera, where the
        team handles its hiring. Your role is {d.role}.
      </Lede>
      <Action href={d.inviteUrl}>Choose a password</Action>
      <BodyText>
        The link works for {d.days} days. After that, you can ask for a code at {d.resetUrl}.
      </BodyText>
    </WorkeraLayout>
  ),
});

export const welcomeRecruiter = (d: { userName: string; dashboardUrl: string }): Email => ({
  subject: 'Welcome to Workera',
  body: (
    <WorkeraLayout preview="Your company is set up">
      <Eyebrow>Welcome</Eyebrow>
      <DisplayHeading>Welcome, {d.userName}.</DisplayHeading>
      <Lede>Your company is set up. Publish a first job, or invite your team.</Lede>
      <Action href={d.dashboardUrl}>Open Workera</Action>
    </WorkeraLayout>
  ),
});

export const welcomeCandidate = (d: { userName: string; portalUrl: string }): Email => ({
  subject: 'Your account is ready',
  body: (
    <WorkeraLayout preview="Your account is ready">
      <Eyebrow>Welcome</Eyebrow>
      <DisplayHeading>Welcome, {d.userName}.</DisplayHeading>
      <Lede>
        Here you can follow your applications, answer messages and offers, and keep your resume for
        the next application.
      </Lede>
      <Action href={d.portalUrl}>Open my account</Action>
    </WorkeraLayout>
  ),
});

export const applicationSubmitted = (d: {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  submittedDate: string;
  trackingUrl: string;
}): Email => ({
  subject: `Application received: ${d.jobTitle} at ${d.companyName}`,
  body: (
    <WorkeraLayout preview="We received your application">
      <Eyebrow>Application received</Eyebrow>
      <DisplayHeading>Thanks, {d.candidateName}.</DisplayHeading>
      <Lede>
        {d.companyName} has your application for <strong>{d.jobTitle}</strong> and will write to you
        when there is news.
      </Lede>
      <Facts rows={[['Position', d.jobTitle], ['Company', d.companyName], ['Received', d.submittedDate]]} />
      <Action href={d.trackingUrl}>Follow your application</Action>
    </WorkeraLayout>
  ),
});

export const applicationStatusUpdate = (d: {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  status: string;
  message: string;
  trackingUrl: string;
}): Email => ({
  subject: `News about your application: ${d.jobTitle}`,
  body: (
    <WorkeraLayout preview={`News about your application at ${d.companyName}`}>
      <Eyebrow>Your application</Eyebrow>
      <DisplayHeading>Hi {d.candidateName},</DisplayHeading>
      <Lede>{d.message}</Lede>
      <Facts rows={[['Position', d.jobTitle], ['Company', d.companyName], ['Status', d.status]]} />
      <Action href={d.trackingUrl}>See your application</Action>
    </WorkeraLayout>
  ),
});

interface InterviewEmail {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  interviewDate: string;
  interviewTime: string;
  interviewType: string;
  duration: number;
  interviewer?: string;
  meetingLink?: string;
  location?: string;
  /** Someone reads the answers to this email. */
  canReply: boolean;
}

const interviewFacts = (d: InterviewEmail): [string, string | undefined][] => [
  ['Date', d.interviewDate],
  ['Time', d.interviewTime],
  ['Length', `${d.duration} minutes`],
  ['Kind', d.interviewType],
  ['With', d.interviewer],
  ['Where', d.location],
];

export const interviewScheduled = (d: InterviewEmail & { changed: boolean }): Email => ({
  subject: `${d.changed ? 'Interview changed' : 'Interview'}: ${d.jobTitle} at ${d.companyName}`,
  body: (
    <WorkeraLayout preview={`${d.interviewDate}, ${d.interviewTime}`}>
      <Eyebrow>{d.changed ? 'Interview changed' : 'Interview'}</Eyebrow>
      <DisplayHeading>Hi {d.candidateName},</DisplayHeading>
      <Lede>
        {d.changed
          ? `Your interview with ${d.companyName} has new details. These are the ones that count.`
          : `${d.companyName} would like to talk with you about the position ${d.jobTitle}.`}
      </Lede>
      <Facts rows={interviewFacts(d)} />
      {d.meetingLink && <Action href={d.meetingLink}>Join the meeting</Action>}
      {d.canReply && <BodyText>If the time does not suit you, just answer this email.</BodyText>}
    </WorkeraLayout>
  ),
});

export const interviewReminder = (d: InterviewEmail): Email => ({
  subject: `Reminder: interview at ${d.companyName}, ${d.interviewDate}`,
  body: (
    <WorkeraLayout preview={`${d.interviewDate}, ${d.interviewTime}`}>
      <Eyebrow>Reminder</Eyebrow>
      <DisplayHeading>Hi {d.candidateName},</DisplayHeading>
      <Lede>
        Your interview with {d.companyName} for the position {d.jobTitle} is coming up.
      </Lede>
      <Facts rows={interviewFacts(d)} />
      {d.meetingLink && <Action href={d.meetingLink}>Join the meeting</Action>}
      {d.canReply && <BodyText>If something came up, just answer this email.</BodyText>}
    </WorkeraLayout>
  ),
});

export const newMessage = (d: {
  recipientName: string;
  senderName: string;
  companyName: string;
  sentAt: string;
  messagePreview: string;
  messageUrl: string;
}): Email => ({
  subject: `New message from ${d.senderName}, ${d.companyName}`,
  body: (
    <WorkeraLayout preview={`${d.senderName} wrote to you`}>
      <Eyebrow>New message</Eyebrow>
      <DisplayHeading>Hi {d.recipientName},</DisplayHeading>
      <Lede>{d.senderName} wrote to you.</Lede>
      <InfoCard>
        <Text style={{ fontSize: 12, color: '#8A8A8A', margin: '0 0 6px 0' }}>{d.sentAt}</Text>
        <Text style={{ fontSize: 15, lineHeight: '1.65', margin: 0, whiteSpace: 'pre-line' }}>
          {d.messagePreview}
        </Text>
      </InfoCard>
      <Action href={d.messageUrl}>Read and answer</Action>
      <BodyText>If you answer this email instead, it goes straight to {d.senderName}.</BodyText>
    </WorkeraLayout>
  ),
});

export const passwordReset = (d: { userName: string; resetLink: string; expiryHours: number }): Email => ({
  subject: 'Set a new password',
  body: (
    <WorkeraLayout
      preview="Set a new password"
      footerNote="If you did not ask for this, you can ignore this email. Your password stays the same."
    >
      <Eyebrow>Password</Eyebrow>
      <DisplayHeading>Hi {d.userName},</DisplayHeading>
      <Lede>choose a new password with this button.</Lede>
      <Action href={d.resetLink}>Set a new password</Action>
      <BodyText>
        The link works for {d.expiryHours === 1 ? 'one hour' : `${d.expiryHours} hours`}.
      </BodyText>
    </WorkeraLayout>
  ),
});

export const offerLetter = (d: {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  compensation: string;
  startDate: string;
  employmentType: string;
  location?: string;
  benefits?: string;
  responseDeadline: string;
  offerUrl: string;
}): Email => ({
  subject: `Your offer from ${d.companyName}`,
  body: (
    <WorkeraLayout preview={`An offer for ${d.jobTitle}`}>
      <Eyebrow>Offer</Eyebrow>
      <DisplayHeading>Congratulations, {d.candidateName}.</DisplayHeading>
      <Lede>
        {d.companyName} would like you to join as <strong>{d.jobTitle}</strong>.
      </Lede>
      <Facts
        rows={[
          ['Pay', d.compensation],
          ['Start', d.startDate],
          ['Contract', d.employmentType],
          ['Location', d.location],
          ['Benefits', d.benefits],
          ['Answer by', d.responseDeadline],
        ]}
      />
      <Action href={d.offerUrl}>Read and answer the offer</Action>
      <BodyText>
        Sign in with this email address, or create an account with it, to accept or decline. For
        questions, just answer this email.
      </BodyText>
    </WorkeraLayout>
  ),
});
