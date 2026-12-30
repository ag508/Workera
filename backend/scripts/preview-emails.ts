// Writes every email with made-up values to backend/email-preview/index.html.
// With an address it also sends them there: npm run preview:emails -- me@example.com
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { ConfigService } from '@nestjs/config';
import { ANSWER_LINE } from '../src/email/answers';
import * as t from '../src/email/react-templates';
import { WorkeraEmailService } from '../src/email/workera-email.service';

const file = join(__dirname, '../.env');
const settings: Record<string, string> = { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env } as any;
process.env.FRONTEND_URL ||= settings.FRONTEND_URL;
const site = settings.FRONTEND_URL || 'http://localhost:3000';
const acme: t.Brand = { name: 'Northwind Foods' };
const who = { candidateName: 'Nora', jobTitle: 'Payroll Lead', companyName: acme.name };
const interview = {
  ...who, interviewDate: 'Thursday, January 14, 2027', interviewTime: '10:30 AM GMT+1', duration: 45,
  interviewType: 'Video call', interviewer: 'Theo Brandt', meetingLink: 'https://meet.example.com/abc', canReply: true,
};
const answerLine = ANSWER_LINE;
const unsubscribeUrl = `${site}/unsubscribe?token=example`;

const EMAILS: [string, t.Email, t.Brand?, Parameters<typeof t.compose>[2]?][] = [
  ['Code', t.otp({ userName: 'Nadia', otpCode: '482913', expiryMinutes: 10 })],
  ['Welcome, team', t.welcomeRecruiter({ userName: 'Nadia', dashboardUrl: `${site}/dashboard` })],
  ['Invitation', t.invitation({ userName: 'Theo', inviterName: 'Nadia Rahman', companyName: acme.name, role: 'Hiring manager', inviteUrl: site, resetUrl: `${site}/forgot-password`, days: 7 })],
  ['Notice', t.notice({ title: 'Approval needed: Payroll Lead', body: 'Nadia Rahman asks for one position in Finance. Please decide by January 8.', url: site, action: 'Open requisition' })],
  ['Welcome, candidate', t.welcomeCandidate({ userName: 'Nora', portalUrl: `${site}/portal` }), acme],
  ['New password', t.passwordReset({ userName: 'Nora', resetLink: site, expiryHours: 1 }), acme],
  ['Application received', t.applicationSubmitted({ ...who, submittedDate: 'December 29, 2026', trackingUrl: `${site}/portal` }), acme],
  ['Application news', t.applicationStatusUpdate({ ...who, status: 'Shortlisted', step: 3, message: 'Good news: you are on the shortlist.', trackingUrl: `${site}/portal` }), acme],
  ['Not selected', t.applicationStatusUpdate({ ...who, status: 'Not selected', message: 'Thank you for your time and interest. The team decided to go on with other applicants this time.', trackingUrl: `${site}/portal` }), acme],
  ['Interview', t.interviewScheduled({ ...interview, changed: false }), acme, { answerLine }],
  ['Interview changed', t.interviewScheduled({ ...interview, meetingLink: undefined, location: 'Harbour Street 4, Hamburg', interviewType: 'On site', changed: true }), acme, { answerLine }],
  ['Interview reminder', t.interviewReminder(interview), acme, { answerLine }],
  ['Interview cancelled', t.interviewCancelled({ ...who, when: `${interview.interviewDate} at ${interview.interviewTime}` }), acme, { answerLine }],
  ['Message', t.newMessage({ recipientName: 'Nora', senderName: 'Theo Brandt', companyName: acme.name, messagePreview: 'Hi Nora,\n\nwould you be able to start in March?\n\nTheo', messageUrl: `${site}/portal/messages` }), acme, { answerLine }],
  ['Offer', t.offerLetter({ ...who, compensation: '62,000 EUR a year', startDate: 'March 1, 2027', employmentType: 'Full time', location: 'Hamburg', benefits: '30 days of vacation, public transport ticket', responseDeadline: 'January 22, 2027', offerUrl: `${site}/portal` }), acme, { answerLine }],
  ['Campaign or email to several', t.letter({ subject: 'New positions in finance', text: 'Hi Nora,\n\nwe are growing our finance team and thought of you.\n\nHave a look at the open positions on our careers page. I am happy to answer questions.\n\nNadia Rahman\nNorthwind Foods' }), acme, { unsubscribeUrl }],
];

(async () => {
  const to = process.argv[2];
  const emails = await Promise.all(EMAILS.map(async ([name, email, brand, extra]) => ({ name, brand, ...(await t.compose(email, brand, extra)) })));
  const folder = join(__dirname, '../email-preview');
  mkdirSync(folder, { recursive: true });
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  writeFileSync(
    join(folder, 'index.html'),
    `<!doctype html><meta charset="utf-8"><title>Emails</title><style>body{font:15px system-ui;margin:32px;color:#1b2126}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:32px}h2{font-size:17px;margin:0}p{margin:4px 0 10px;color:#586169}iframe{width:100%;height:640px;border:1px solid #dde1e5;border-radius:8px}details{margin-top:8px}pre{white-space:pre-wrap;background:#f1f3f5;padding:12px}</style><h1>Emails Workera sends</h1><main>` +
      emails.map((e) => `<section><h2>${escape(e.name)}</h2><p>${escape(e.subject)}</p><iframe title="${escape(e.name)}" srcdoc="${escape(e.html)}"></iframe><details><summary>As plain text</summary><pre>${escape(e.text)}</pre></details></section>`).join('') +
      '</main>',
  );
  console.log(`${emails.length} emails written to ${join(folder, 'index.html')}`);
  if (!to) return;
  const service = new WorkeraEmailService(new ConfigService(settings), null);
  if (!service.isReady()) throw new Error('Email is not set up in backend/.env');
  let failed = 0;
  for (const { name, brand, subject, html, text } of emails) {
    const { success, error } = await service.sendOnce({ to, subject, html, text, onBehalfOf: brand?.name }, randomUUID());
    if (!success) failed++;
    console.log(success ? 'sent  ' : 'FAILED', name, error || '');
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
