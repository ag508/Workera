import * as React from 'react';
import { render, toPlainText } from '@react-email/render';
import { Action, Brand, Facts, Highlight, Lines, P, Progress, Quote, Sheet, Title, PLATFORM } from './layout';
import { PRODUCT } from '../../common/brand';

export { PLATFORM };
export type { Brand };

/**
 * Every email Workeon writes. A template is a function of exactly the values it
 * shows, so a missing or misspelled one does not compile, and React escapes
 * what people typed. `compose` puts it on the sheet of whoever sends it.
 */
export interface Email {
  subject: string;
  preview: string;
  footnote?: string;
  body: React.ReactElement;
}

export async function compose(
  { subject, body, ...sheet }: Email,
  brand: Brand = PLATFORM,
  extra: { answerLine?: string; unsubscribeUrl?: string } = {},
): Promise<{ subject: string; html: string; text: string }> {
  const html = await render(<Sheet brand={brand} {...sheet} {...extra}>{body}</Sheet>);
  return { subject, html, text: toPlainText(html, { selectors: [{ selector: 'table.facts', format: 'dataTable' }] }) };
}

// ---- From Workeon -------------------------------------------------------------------

export const otp = (d: { userName: string; otpCode: string; expiryMinutes: number }): Email => ({
  subject: `Your ${PRODUCT} code: ${d.otpCode}`,
  preview: `It works for ${d.expiryMinutes} minutes.`,
  footnote: 'If you did not ask for this code, you can ignore this email.',
  body: (
    <>
      <Title>Your code</Title>
      <P>Hi {d.userName}, enter this code to continue.</P>
      <Highlight main={d.otpCode} code />
      <P soft>It works for {d.expiryMinutes} minutes. Nobody from {PRODUCT} will ever ask you for it.</P>
    </>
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
  subject: `${d.inviterName} invited you to ${d.companyName} on ${PRODUCT}`,
  preview: 'Choose a password to join the team.',
  body: (
    <>
      <Title>Join {d.companyName} on {PRODUCT}</Title>
      <P>
        Hi {d.userName}, {d.inviterName} invited you to the place where {d.companyName} handles its
        hiring. Your role is <strong>{d.role}</strong>.
      </P>
      <Action href={d.inviteUrl}>Choose a password</Action>
      <P soft>The link works for {d.days} days. After that, you can ask for a code at {d.resetUrl}.</P>
    </>
  ),
});

export const welcomeRecruiter = (d: { userName: string; dashboardUrl: string }): Email => ({
  subject: `Welcome to ${PRODUCT}`,
  preview: 'Your company is set up.',
  body: (
    <>
      <Title>Welcome, {d.userName}</Title>
      <P>Your company is set up. Publish a first job, or invite your team so that you can decide together.</P>
      <Action href={d.dashboardUrl}>Open {PRODUCT}</Action>
    </>
  ),
});

/** For events that need no email of their own. */
export const notice = (d: { title: string; body: string; url: string; action: string }): Email => ({
  subject: d.title,
  preview: d.body,
  body: (
    <>
      <Title>{d.title}</Title>
      {d.body && <P>{d.body}</P>}
      <Action href={d.url}>{d.action}</Action>
    </>
  ),
});

export const passwordReset = (d: { userName: string; resetLink: string; expiryHours: number }): Email => ({
  subject: 'Set a new password',
  preview: 'The link works only for a short time.',
  footnote: 'If you did not ask for this, you can ignore this email. Your password stays the same.',
  body: (
    <>
      <Title>Set a new password</Title>
      <P>Hi {d.userName}, use this button to choose a new password.</P>
      <Action href={d.resetLink}>Choose a new password</Action>
      <P soft>The link works for {d.expiryHours === 1 ? 'one hour' : `${d.expiryHours} hours`}.</P>
    </>
  ),
});

// ---- From the hiring company --------------------------------------------------------

export const welcomeCandidate = (d: { userName: string; portalUrl: string }): Email => ({
  subject: 'Your account is ready',
  preview: 'Follow your applications and answer messages in one place.',
  body: (
    <>
      <Title>Your account is ready</Title>
      <P>
        Hi {d.userName}, here you can follow your applications, answer messages and offers, and keep
        your resume for the next application.
      </P>
      <Action href={d.portalUrl}>Open my account</Action>
    </>
  ),
});

const STAGES = 6;

export const applicationSubmitted = (d: {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  submittedDate: string;
  trackingUrl: string;
}): Email => ({
  subject: `Application received: ${d.jobTitle} at ${d.companyName}`,
  preview: `${d.companyName} will write to you when there is news.`,
  body: (
    <>
      <Title>We have your application</Title>
      <P>
        Hi {d.candidateName}, thank you for applying at {d.companyName}. You will hear from us when
        there is news.
      </P>
      <Progress step={1} of={STAGES} label="Received" />
      <Facts rows={[['Position', d.jobTitle], ['Received', d.submittedDate]]} />
      <Action href={d.trackingUrl}>Follow your application</Action>
    </>
  ),
});

export const applicationStatusUpdate = (d: {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  status: string;
  message: string;
  /** From 1 to 6; missing when the application has ended. */
  step?: number;
  trackingUrl: string;
}): Email => ({
  subject: `News about your application: ${d.jobTitle}`,
  preview: d.message,
  body: (
    <>
      <Title>News about your application</Title>
      <P>Hi {d.candidateName},</P>
      <P>{d.message}</P>
      {d.step && <Progress step={d.step} of={STAGES} label={d.status} />}
      <Facts rows={[['Position', d.jobTitle], ['Company', d.companyName], ['Status', d.step ? undefined : d.status]]} />
      <Action href={d.trackingUrl}>See your application</Action>
    </>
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

const InterviewDetails = ({ d }: { d: InterviewEmail }) => (
  <>
    <Highlight main={d.interviewDate} more={`${d.interviewTime}, ${d.duration} minutes`} />
    <Facts rows={[['Position', d.jobTitle], ['Kind', d.interviewType], ['With', d.interviewer], ['Where', d.location]]} />
    {d.meetingLink && <Action href={d.meetingLink}>Join the meeting</Action>}
  </>
);

export const interviewScheduled = (d: InterviewEmail & { changed: boolean }): Email => ({
  subject: `${d.changed ? 'Interview changed' : 'Interview'}: ${d.jobTitle} at ${d.companyName}`,
  preview: `${d.interviewDate}, ${d.interviewTime}`,
  body: (
    <>
      <Title>{d.changed ? 'Your interview has changed' : 'Your interview'}</Title>
      <P>
        Hi {d.candidateName},{' '}
        {d.changed
          ? `your interview with ${d.companyName} has new details. These are the ones that count.`
          : `${d.companyName} would like to talk with you.`}
      </P>
      <InterviewDetails d={d} />
      {d.canReply && <P soft>If the time does not suit you, just answer this email.</P>}
    </>
  ),
});

export const interviewReminder = (d: InterviewEmail): Email => ({
  subject: `Reminder: interview at ${d.companyName}, ${d.interviewDate}`,
  preview: `${d.interviewDate}, ${d.interviewTime}`,
  body: (
    <>
      <Title>Your interview is coming up</Title>
      <P>Hi {d.candidateName}, this is a reminder of your interview with {d.companyName}.</P>
      <InterviewDetails d={d} />
      {d.canReply && <P soft>If something came up, just answer this email.</P>}
    </>
  ),
});

export const interviewCancelled = (d: { candidateName: string; jobTitle: string; companyName: string; when: string }): Email => ({
  subject: `Interview cancelled: ${d.jobTitle}`,
  preview: `It was planned for ${d.when}.`,
  body: (
    <>
      <Title>Your interview is cancelled</Title>
      <P>
        Hi {d.candidateName}, your interview with {d.companyName} will not take place. We will be in
        touch about the next steps.
      </P>
      <Facts rows={[['Position', d.jobTitle], ['Was planned', d.when]]} />
      <P soft>For questions, just answer this email.</P>
    </>
  ),
});

export const newMessage = (d: {
  recipientName: string;
  senderName: string;
  companyName: string;
  messagePreview: string;
  messageUrl: string;
}): Email => ({
  subject: `New message from ${d.senderName}, ${d.companyName}`,
  preview: d.messagePreview.slice(0, 120),
  body: (
    <>
      <Title>{d.senderName} wrote to you</Title>
      <Quote>{d.messagePreview}</Quote>
      <Action href={d.messageUrl}>Read and answer</Action>
      <P soft>You can also just answer this email. It goes to {d.senderName}.</P>
    </>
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
  preview: `We would like you to join as ${d.jobTitle}.`,
  body: (
    <>
      <Title>Congratulations, {d.candidateName}</Title>
      <P>
        {d.companyName} would like you to join as <strong>{d.jobTitle}</strong>.
      </P>
      <Highlight main={d.compensation} more={`Starting ${d.startDate}`} />
      <Facts rows={[['Contract', d.employmentType], ['Location', d.location], ['Benefits', d.benefits], ['Answer by', d.responseDeadline]]} />
      <Action href={d.offerUrl}>Read and answer the offer</Action>
      <P soft>
        Sign in with this email address, or create an account with it, to accept or decline. For
        questions, just answer this email.
      </P>
    </>
  ),
});

/** What a teammate wrote themselves: to several candidates, or as a campaign. */
export const letter = (d: { subject: string; text: string }): Email => ({
  subject: d.subject,
  preview: d.text.replace(/\s+/g, ' ').slice(0, 120),
  body: (
    <>
      {d.text.trim().split(/\n{2,}/).map((part, i) => (
        <P key={i}><Lines text={part} /></P>
      ))}
    </>
  ),
});
