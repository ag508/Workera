import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import { DataSource } from 'typeorm';
import { Tenant } from '../database/entities/tenant.entity';
import { User } from '../database/entities/user.entity';
import * as nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { render as renderReactEmail } from '@react-email/render';
import { ANSWER_LINE, Answers } from './answers';
import * as templates from './react-templates';

/** Minimal HTML→text for email plaintext alternatives. */
function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export interface SendEmailOptions {
  to: string | string[];
  subject?: string;
  html?: string;
  text?: string;
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string;
  /** Comes back in the headers of an answer, and says where it belongs. See `answers()`. */
  reference?: string;
  /** For bulk mail: adds the one-click unsubscribe headers. */
  unsubscribeUrl?: string;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
    contentType?: string;
  }>;
}

const referenceHeaders = ({ reference }: SendEmailOptions): Record<string, string> =>
  reference ? { References: `<${reference}.0@workera>` } : {};

const unsubscribeHeaders = ({ unsubscribeUrl }: SendEmailOptions): Record<string, string> =>
  unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>` } : {};

type Data<T extends (data: any) => unknown> = Parameters<T>[0];
type Result = Promise<{ success: boolean; messageId?: string; error?: string }>;

type Provider = 'resend' | 'smtp' | 'none';

@Injectable()
export class WorkeraEmailService {
  private readonly logger = new Logger(WorkeraEmailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private resend: Resend | null = null;
  private provider: Provider = 'none';
  private get isConfigured(): boolean {
    return this.provider !== 'none';
  }

  constructor(
    private configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {
    this.initializeProvider();
  }

  /** Pick Resend if an API key is set; otherwise fall back to SMTP. */
  private initializeProvider(): void {
    const resendKey = this.configService.get<string>('RESEND_API_KEY');
    if (resendKey) {
      try {
        this.resend = new Resend(resendKey);
        this.provider = 'resend';
        const sender = this.getSender();
        this.logger.log(
          `Email provider: Resend (from="${sender.name} <${sender.email}>")`,
        );
        return;
      } catch (err) {
        this.logger.error(
          `Failed to initialize Resend, falling back to SMTP: ${(err as Error).message}`,
        );
      }
    }
    if (this.initializeTransporter()) {
      this.provider = 'smtp';
    } else {
      this.provider = 'none';
    }
  }

  /**
   * Initialize nodemailer transporter from environment variables
   */
  private initializeTransporter(): boolean {
    const host = this.configService.get<string>('SMTP_HOST');
    const port = this.configService.get<number>('SMTP_PORT');
    // Support both SMTP_USER and SMTP_FROM for authentication
    const user = this.configService.get<string>('SMTP_USER') || this.configService.get<string>('SMTP_FROM');
    const pass = this.configService.get<string>('SMTP_PASSWORD');

    // For a test mailbox on this computer, which has neither accounts nor encryption.
    const plain = this.configService.get<string>('SMTP_TLS') === 'false';

    if (!host || (!plain && (!user || !pass))) {
      this.logger.warn('SMTP not configured. Emails will be logged but not sent.');
      this.logger.warn(`Missing: ${!host ? 'SMTP_HOST ' : ''}${!user ? 'SMTP_USER/SMTP_FROM ' : ''}${!pass ? 'SMTP_PASSWORD' : ''}`);
      return false;
    }

    try {
      const smtpPort = Number(port) || 587;
      const secure = smtpPort === 465;
      this.transporter = nodemailer.createTransport({
        host,
        port: smtpPort,
        secure, // true for 465 (implicit TLS), false for 587 (STARTTLS)
        auth: user && pass ? { user, pass } : undefined,
        requireTLS: !secure && !plain, // STARTTLS when not secure
        ignoreTLS: plain,
        tls: {
          rejectUnauthorized: false, // Accept self-signed/wildcard certs
          minVersion: 'TLSv1.2',
        },
        // Generous timeouts — cPanel SMTP on 465 can be slow to greet.
        connectionTimeout: 20_000,
        greetingTimeout: 20_000,
        socketTimeout: 30_000,
        pool: true,
        maxConnections: 3,
      });

      this.logger.log(`Email service initialized with SMTP host: ${host}:${smtpPort} (secure=${secure})`);

      // Fire-and-forget verify so misconfiguration surfaces with real detail
      // on boot instead of only when an email is sent.
      this.transporter
        .verify()
        .then(() => this.logger.log('SMTP connection verified'))
        .catch((err) =>
          this.logger.warn(`SMTP verify failed: ${err?.message || err}`),
        );

      return true;
    } catch (error) {
      this.logger.error('Failed to initialize email transporter:', error);
      return false;
    }
  }

  /**
   * Get sender information from environment. Supports both RESEND_* and
   * SMTP_* conventions — the first that's set wins.
   */
  private getSender(): { name: string; email: string } {
    const name =
      this.configService.get<string>('RESEND_FROM_NAME') ||
      this.configService.get<string>('SMTP_FROM_NAME') ||
      'Workera';
    const email =
      this.configService.get<string>('RESEND_FROM') ||
      this.configService.get<string>('SMTP_FROM') ||
      // Safe default for dev: Resend's onboarding address delivers to verified
      // test recipients so new projects work without domain verification.
      'onboarding@resend.dev';
    return { name, email };
  }

  /**
   * Send a raw email
   */
  async sendEmail(options: SendEmailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const sender = this.getSender();
    const toAddresses = Array.isArray(options.to) ? options.to.join(', ') : options.to;
    const toArray = Array.isArray(options.to) ? options.to : [options.to];

    // Subjects can hold one-time codes, which do not belong in a log.
    this.logger.log(`Email "${options.subject.replace(/\d{4,}/g, '****')}" to ${toAddresses}`);

    if (!this.isConfigured && process.env.NODE_ENV === 'production') {
      this.logger.error('Email not sent: no provider is configured');
      return { success: false, error: 'Email is not set up on this server' };
    }
    if (!this.isConfigured) {
      this.logger.warn('Email not sent (no provider configured). Content:');
      this.logger.debug(`Subject: ${options.subject}`);
      this.logger.debug(`HTML: ${options.html?.substring(0, 500)}...`);
      return { success: true, messageId: 'dev-mode-no-send' };
    }

    // Plain-text fallback (good for deliverability + accessibility).
    const textBody =
      options.text ||
      (options.html ? htmlToPlainText(options.html) : undefined);

    // ---------- Resend ----------
    if (this.provider === 'resend' && this.resend) {
      try {
        const fromAddress = `${sender.name} <${sender.email}>`;
        const attachments = options.attachments?.map((att) => ({
          filename: att.filename,
          content:
            typeof att.content === 'string'
              ? att.content
              : Buffer.from(att.content),
          contentType: att.contentType,
        }));
        const cc = options.cc
          ? Array.isArray(options.cc)
            ? options.cc
            : [options.cc]
          : undefined;
        const bcc = options.bcc
          ? Array.isArray(options.bcc)
            ? options.bcc
            : [options.bcc]
          : undefined;

        const { data, error } = await this.resend.emails.send({
          from: fromAddress,
          to: toArray,
          cc,
          bcc,
          subject: options.subject || '(no subject)',
          html: options.html,
          text: textBody,
          replyTo: options.replyTo || sender.email,
          attachments,
          headers: {
            'X-Mailer': 'Workera/1.0',
            'Auto-Submitted': 'auto-generated',
            ...referenceHeaders(options),
            ...unsubscribeHeaders(options),
          },
        });
        if (error) {
          this.logger.error(`❌ Resend send failed: ${error.message}`);
          return { success: false, error: error.message };
        }
        this.logger.log(`✅ Email sent via Resend: ${data?.id}`);
        return { success: true, messageId: data?.id };
      } catch (err: any) {
        this.logger.error(`❌ Resend threw: ${err?.message || err}`);
        return { success: false, error: err?.message || String(err) };
      }
    }

    // ---------- SMTP (nodemailer fallback) ----------
    if (!this.transporter) {
      return { success: false, error: 'No email transport configured' };
    }
    try {
      const fromAddress = `"${sender.name}" <${sender.email}>`;
      const mailOptions: nodemailer.SendMailOptions = {
        from: fromAddress,
        to: toAddresses,
        subject: options.subject,
        text: textBody,
        html: options.html,
        replyTo: options.replyTo || sender.email,
        // Envelope (MAIL FROM) matches header From so SPF aligns.
        envelope: {
          from: sender.email,
          to: toAddresses,
        },
        // Generate a Message-ID from our sending domain so Gmail treats the
        // message as coming from a stable source.
        messageId: `<${options.reference ? `${options.reference}.` : ''}${Date.now()}.${randomBytes(6).toString('hex')}@${sender.email.split('@')[1]}>`,
        date: new Date(),
        headers: {
          'X-Mailer': 'Workera/1.0',
          'Auto-Submitted': 'auto-generated',
          ...referenceHeaders(options),
          ...unsubscribeHeaders(options),
        },
      };

      if (options.cc) {
        mailOptions.cc = Array.isArray(options.cc) ? options.cc.join(', ') : options.cc;
      }

      if (options.bcc) {
        mailOptions.bcc = Array.isArray(options.bcc) ? options.bcc.join(', ') : options.bcc;
      }

      if (options.attachments) {
        mailOptions.attachments = options.attachments.map(att => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType,
        }));
      }

      const result = await this.transporter.sendMail(mailOptions);
      this.logger.log(`✅ Email sent: ${result.messageId}`);

      return { success: true, messageId: result.messageId };
    } catch (error: any) {
      this.logger.error(`❌ Failed to send email: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Where answers to an email go: into the connected mailbox, from which they
   * are added to the conversation, or else to the person's own address.
   */
  async answers({ tenantId, email, threadId }: Answers): Promise<{ replyTo: string; reference?: string }> {
    const { manager } = this.dataSource;
    const tenant = await manager.findOneBy(Tenant, { id: tenantId });
    const mailbox = (tenant?.settings as any)?.jobBoards?.mailbox;
    if (!mailbox?.on || !isEmail(mailbox.user)) return { replyTo: email };
    if (threadId) return { replyTo: mailbox.user, reference: `workera.t.${threadId}` };
    const user = await manager.findOneBy(User, { tenantId, email });
    return user ? { replyTo: mailbox.user, reference: `workera.u.${user.id}` } : { replyTo: email };
  }

  /** False in development without credentials, where messages are only logged. */
  isReady(): boolean {
    return this.isConfigured;
  }

  /** A short notice to a teammate, for events without a designed template. */
  async sendNotice(to: string, notice: { title: string; body: string; path: string; action: string }) {
    const escape = (text: string) =>
      text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const url = `${process.env.FRONTEND_URL || 'http://localhost:3000'}${notice.path}`;
    return this.sendEmail({
      to,
      subject: notice.title,
      html:
        `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1f2933">` +
        `<h2 style="font-size:18px">${escape(notice.title)}</h2><p>${escape(notice.body)}</p>` +
        `<p><a href="${escape(url)}" style="background:#007040;color:#fff;padding:10px 18px;` +
        `border-radius:6px;text-decoration:none">${escape(notice.action)}</a></p></div>`,
    });
  }

  // ---- One method per designed email -------------------------------------------------

  sendOTP(email: string, userName: string, otpCode: string, expiryMinutes = 10): Result {
    return this.send(email, templates.otp({ userName, otpCode, expiryMinutes }));
  }

  sendInvitation(email: string, data: Data<typeof templates.invitation>): Result {
    return this.send(email, templates.invitation(data));
  }

  sendWelcomeRecruiter(email: string, userName: string, dashboardUrl: string): Result {
    return this.send(email, templates.welcomeRecruiter({ userName, dashboardUrl }));
  }

  sendWelcomeCandidate(email: string, userName: string, portalUrl: string): Result {
    return this.send(email, templates.welcomeCandidate({ userName, portalUrl }));
  }

  sendApplicationSubmitted(email: string, data: Data<typeof templates.applicationSubmitted>): Result {
    return this.send(email, templates.applicationSubmitted(data));
  }

  sendApplicationStatusUpdate(email: string, data: Data<typeof templates.applicationStatusUpdate>): Result {
    return this.send(email, templates.applicationStatusUpdate(data));
  }

  sendInterviewScheduled(
    email: string,
    data: Omit<Data<typeof templates.interviewScheduled>, 'canReply'>,
    answers?: Answers,
  ): Result {
    return this.send(email, templates.interviewScheduled({ ...data, canReply: !!answers }), answers);
  }

  sendInterviewReminder(
    email: string,
    data: Omit<Data<typeof templates.interviewReminder>, 'canReply'>,
    answers?: Answers,
  ): Result {
    return this.send(email, templates.interviewReminder({ ...data, canReply: !!answers }), answers);
  }

  sendNewMessageNotification(email: string, data: Data<typeof templates.newMessage>, answers: Answers): Result {
    return this.send(email, templates.newMessage(data), answers);
  }

  sendPasswordReset(email: string, userName: string, resetLink: string, expiryHours = 1): Result {
    return this.send(email, templates.passwordReset({ userName, resetLink, expiryHours }));
  }

  sendOfferLetter(email: string, data: Data<typeof templates.offerLetter>, answers: Answers): Result {
    return this.send(email, templates.offerLetter(data), answers);
  }

  private async send(to: string, { subject, body }: ReturnType<typeof templates.otp>, answers?: Answers): Result {
    const back = answers && (await this.answers(answers));
    let html = await renderReactEmail(body);
    if (back?.reference) {
      const line = `<div style="padding:8px;text-align:center;font:12px Arial,sans-serif;color:#8a8a8a">${ANSWER_LINE}</div>`;
      html = html.replace(/<body[^>]*>/, (tag) => tag + line);
    }
    return this.sendEmail({ to, subject, html, ...back });
  }

  /**
   * Test email connection
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured || !this.transporter) {
      return { success: false, message: 'SMTP not configured' };
    }

    try {
      await this.transporter.verify();
      return { success: true, message: 'SMTP connection successful' };
    } catch (error: any) {
      return { success: false, message: `SMTP connection failed: ${error.message}` };
    }
  }
}
