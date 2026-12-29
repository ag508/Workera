import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { render as renderReactEmail } from '@react-email/render';
import * as React from 'react';
import { EMAIL_TEMPLATES, EmailTemplateId } from './email-templates';
import { REACT_EMAIL_TEMPLATES } from './react-templates';
import { ResendTemplatesService } from './resend-templates.service';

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
  /** For bulk mail: adds the one-click unsubscribe headers. */
  unsubscribeUrl?: string;
  attachments?: Array<{
    filename: string;
    content: Buffer | string;
    contentType?: string;
  }>;
}

const unsubscribeHeaders = ({ unsubscribeUrl }: SendEmailOptions): Record<string, string> =>
  unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>` } : {};

export interface SendTemplateEmailOptions {
  to: string | string[];
  templateId: EmailTemplateId;
  data: Record<string, any>;
  cc?: string | string[];
  bcc?: string | string[];
  attachments?: SendEmailOptions['attachments'];
}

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
    @Optional()
    private readonly resendTemplates?: ResendTemplatesService,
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

    if (!host || !user || !pass) {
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
        auth: { user, pass },
        requireTLS: !secure, // STARTTLS when not secure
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
        messageId: `<${Date.now()}.${Math.random().toString(36).slice(2)}@${sender.email.split('@')[1]}>`,
        date: new Date(),
        headers: {
          'X-Mailer': 'Workera/1.0',
          'Auto-Submitted': 'auto-generated',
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
   * Send email using a template
   */
  async sendTemplateEmail(options: SendTemplateEmailOptions): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const template = EMAIL_TEMPLATES[options.templateId];

    if (!template) {
      return { success: false, error: `Template not found: ${options.templateId}` };
    }

    const data = {
      ...options.data,
      privacyUrl: options.data.privacyUrl || 'https://workera.ai/privacy',
      termsUrl: options.data.termsUrl || 'https://workera.ai/terms',
      unsubscribeUrl: options.data.unsubscribeUrl || 'https://workera.ai/unsubscribe',
    };

    // Interpolate subject locally (Resend templates don't carry the subject).
    const subject = this.interpolate(template.subject, data);

    // Fast path: Resend provider + a synced Resend template ID → send via the
    // stored template (Resend renders server-side using its own engine).
    const resendId =
      this.provider === 'resend' && this.resendTemplates?.isReady()
        ? this.resendTemplates.getTemplateId(options.templateId)
        : null;

    if (this.provider === 'resend' && this.resend && resendId) {
      return this.sendViaResendTemplate({
        to: options.to,
        cc: options.cc,
        bcc: options.bcc,
        subject,
        templateId: resendId,
        variables: data,
        attachments: options.attachments,
      });
    }

    // Fallback: render the React-Email template locally (branded design).
    // If no React template exists for this ID, fall back to legacy HTML.
    let htmlContent: string;
    const reactTmpl = (REACT_EMAIL_TEMPLATES as any)[options.templateId];
    if (reactTmpl) {
      try {
        const raw = await renderReactEmail(
          React.createElement(reactTmpl.Component, {}),
          { pretty: false },
        );
        htmlContent = this.interpolate(raw, data);
      } catch (err) {
        this.logger.warn(
          `React render failed for ${options.templateId}, using legacy HTML: ${(err as Error).message}`,
        );
        htmlContent = this.interpolate(template.htmlContent, data);
        htmlContent = htmlContent.replace(
          /{{#if (\w+)}}([\s\S]*?){{\/if}}/g,
          (_m, variable, content) => (data[variable] ? content : ''),
        );
      }
    } else {
      htmlContent = this.interpolate(template.htmlContent, data);
      htmlContent = htmlContent.replace(
        /{{#if (\w+)}}([\s\S]*?){{\/if}}/g,
        (_m, variable, content) => (data[variable] ? content : ''),
      );
    }

    return this.sendEmail({
      to: options.to,
      subject,
      html: htmlContent,
      cc: options.cc,
      bcc: options.bcc,
      attachments: options.attachments,
    });
  }

  private interpolate(text: string, data: Record<string, any>): string {
    return text.replace(/\{\{\s*([A-Za-z0-9_\.]+)\s*\}\}/g, (_m, key) =>
      data[key] !== undefined && data[key] !== null ? String(data[key]) : '',
    );
  }

  private async sendViaResendTemplate(opts: {
    to: string | string[];
    cc?: string | string[];
    bcc?: string | string[];
    subject: string;
    templateId: string;
    variables: Record<string, any>;
    attachments?: SendEmailOptions['attachments'];
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    if (!this.resend) {
      return { success: false, error: 'Resend client not initialized' };
    }
    const sender = this.getSender();
    const toArray = Array.isArray(opts.to) ? opts.to : [opts.to];
    const cc = opts.cc ? (Array.isArray(opts.cc) ? opts.cc : [opts.cc]) : undefined;
    const bcc = opts.bcc ? (Array.isArray(opts.bcc) ? opts.bcc : [opts.bcc]) : undefined;

    // Resend expects string values only; coerce all non-strings.
    const variables: Record<string, string> = {};
    for (const [k, v] of Object.entries(opts.variables)) {
      variables[k] = v === undefined || v === null ? '' : String(v);
    }

    const attachments = opts.attachments?.map((att) => ({
      filename: att.filename,
      content: typeof att.content === 'string' ? att.content : Buffer.from(att.content),
      contentType: att.contentType,
    }));

    try {
      this.logger.log(`📧 Template email: "${opts.subject}" to ${toArray.join(', ')} via Resend template ${opts.templateId}`);
      const { data, error } = await (this.resend.emails.send as any)({
        from: `${sender.name} <${sender.email}>`,
        to: toArray,
        cc,
        bcc,
        subject: opts.subject,
        replyTo: sender.email,
        template: {
          id: opts.templateId,
          variables,
        },
        attachments,
        headers: {
          'X-Mailer': 'Workera/1.0',
          'List-Unsubscribe': `<mailto:${sender.email}?subject=unsubscribe>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      });
      if (error) {
        this.logger.error(`❌ Resend template send failed: ${error.message}`);
        return { success: false, error: error.message };
      }
      this.logger.log(`✅ Template email sent via Resend: ${data?.id}`);
      return { success: true, messageId: data?.id };
    } catch (err: any) {
      this.logger.error(`❌ Resend template threw: ${err?.message || err}`);
      return { success: false, error: err?.message || String(err) };
    }
  }

  // ============================================================================
  // CONVENIENCE METHODS
  // ============================================================================

  /**
   * Send OTP verification email
   */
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

  async sendOTP(email: string, userName: string, otpCode: string, expiryMinutes: number = 10): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'OTP_VERIFICATION',
      data: { userName, otpCode, expiryMinutes },
    });
  }

  /**
   * Send email verification link
   */
  async sendEmailVerification(email: string, userName: string, verificationLink: string, expiryHours: number = 24): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'EMAIL_VERIFICATION',
      data: { userName, verificationLink, expiryHours },
    });
  }

  /**
   * Send welcome email to recruiter
   */
  async sendWelcomeRecruiter(email: string, userName: string, dashboardUrl: string): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'WELCOME_RECRUITER',
      data: { userName, dashboardUrl },
    });
  }

  /**
   * Send welcome email to candidate
   */
  async sendWelcomeCandidate(email: string, userName: string, portalUrl: string): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'WELCOME_CANDIDATE',
      data: { userName, portalUrl },
    });
  }

  /**
   * Send application submitted confirmation
   */
  async sendApplicationSubmitted(
    email: string,
    data: {
      candidateName: string;
      jobTitle: string;
      companyName: string;
      applicationId: string;
      submittedDate: string;
      responseTime?: string;
      trackingUrl: string;
    },
  ): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'APPLICATION_SUBMITTED',
      data: { ...data, responseTime: data.responseTime || '5-7 business days' },
    });
  }

  /**
   * Send application status update
   */
  async sendApplicationStatusUpdate(
    email: string,
    data: {
      candidateName: string;
      jobTitle: string;
      companyName: string;
      previousStatus: string;
      newStatus: string;
      updateDate: string;
      statusMessage?: string;
      trackingUrl: string;
    },
  ): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'APPLICATION_STATUS_UPDATE',
      data,
    });
  }

  /**
   * Send interview scheduled email
   */
  async sendInterviewScheduled(
    email: string,
    data: {
      candidateName: string;
      jobTitle: string;
      companyName: string;
      interviewDate: string;
      interviewTime: string;
      timezone?: string;
      interviewType: string;
      duration: number;
      interviewers: string;
      meetingLink?: string;
      location?: string;
      notes?: string;
      calendarLink?: string;
    },
  ): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'INTERVIEW_SCHEDULED',
      data: { ...data, timezone: data.timezone || 'UTC' },
    });
  }

  /**
   * Send interview reminder
   */
  async sendInterviewReminder(
    email: string,
    data: {
      candidateName: string;
      jobTitle: string;
      companyName: string;
      interviewDate: string;
      interviewTime: string;
      hoursUntil: number;
      meetingLink?: string;
      location?: string;
      interviewers: string;
    },
  ): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'INTERVIEW_REMINDER',
      data,
    });
  }

  /**
   * Send new message notification
   */
  async sendNewMessageNotification(
    email: string,
    data: {
      recipientName: string;
      senderName: string;
      companyName: string;
      sentAt: string;
      messagePreview: string;
      messageUrl: string;
    },
  ): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'NEW_MESSAGE',
      data,
    });
  }

  /**
   * Send password reset email
   */
  async sendPasswordReset(email: string, userName: string, resetLink: string, expiryHours: number = 1): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'PASSWORD_RESET',
      data: { userName, resetLink, expiryHours },
    });
  }

  /**
   * Send offer letter
   */
  async sendOfferLetter(
    email: string,
    data: {
      candidateName: string;
      jobTitle: string;
      companyName: string;
      department: string;
      startDate: string;
      compensation: string;
      employmentType: string;
      location?: string;
      benefits?: string;
      responseDeadline: string;
      offerUrl: string;
      senderName: string;
      senderEmail: string;
    },
    attachment?: { filename: string; content: Buffer },
  ): Promise<{ success: boolean; error?: string }> {
    return this.sendTemplateEmail({
      to: email,
      templateId: 'OFFER_LETTER',
      data,
      attachments: attachment ? [{ ...attachment, contentType: 'application/pdf' }] : undefined,
    });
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
