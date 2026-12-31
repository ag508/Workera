import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import { DataSource } from 'typeorm';
import { seal, unseal } from '../common/secrets';
import { OutgoingEmail } from '../database/entities/outgoing-email.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { User } from '../database/entities/user.entity';
import * as nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { ANSWER_LINE, Answers } from './answers';
import * as templates from './react-templates';
import { PRODUCT } from '../common/brand';

/** Shown as the sender, so it must not break out of the name. */
const plainName = (name: string) => name.replace(/["<>\\\r\n,;:@]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Nobody has these. The demo company uses them, and bounces hurt the sender's reputation. */
const MADE_UP = /(@example\.(com|net|org)|\.example)$/i;

/** After each failed try. Then every three hours, until the email is no longer of use. */
const WAIT_SECONDS = [10, 60, 300, 900, 3600];
const WAIT_LONGEST_SECONDS = 3 * 3600;
const KEEP_MS = 3 * 86400000;
/** Longer than sending takes. After that, the server that was sending it must have stopped. */
const SENDING_MS = 5 * 60000;

export interface SendEmailOptions {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
  /** The company it is sent for: "Acme via Workeon". */
  onBehalfOf?: string;
  /** Comes back in the headers of an answer, and says where it belongs. See `answers()`. */
  reference?: string;
  /** For bulk mail: adds the one-click unsubscribe headers. */
  unsubscribeUrl?: string;
}

/** What happens to an email that cannot be sent at once. */
export interface Waiting {
  tenantId?: string;
  /** Hears about it if the email is lost. Without one, the administrators do. */
  teammate?: string;
  quiet?: boolean;
  /** A newer email to the same person with the same topic takes its place. */
  topic?: string;
  /** From then on the email is of no use. */
  until?: Date;
  /** Do not even try now, because the one before could not be sent either. */
  notNow?: boolean;
}

const referenceHeaders = ({ reference }: SendEmailOptions): Record<string, string> =>
  reference ? { References: `<${reference}.0@workeon>` } : {};

const unsubscribeHeaders = ({ unsubscribeUrl }: SendEmailOptions): Record<string, string> =>
  unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>` } : {};

type Data<T extends (data: any) => unknown> = Parameters<T>[0];
export interface SendResult {
  /** The provider has the email, or Workeon keeps it and goes on trying. */
  success: boolean;
  queued?: boolean;
  /** Nobody keeps it, but another try may work. */
  later?: boolean;
  messageId?: string;
  error?: string;
}
type Result = Promise<SendResult>;

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60000);

type Provider = 'resend' | 'smtp' | 'none';

interface AboutInterview {
  id: string;
  scheduledAt: Date;
}
/** Only the latest news about an interview counts, and only until it begins. */
const about = ({ id, scheduledAt }: AboutInterview): Waiting => ({ topic: `interview ${id}`, until: scheduledAt });

interface Sending extends Waiting {
  answers?: Answers;
  unsubscribeUrl?: string;
  /** The sender keeps its own list, with this name for the email. */
  onceAs?: string;
  /** About a company, but in Workeon's own name. */
  fromPlatform?: boolean;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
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
      PRODUCT;
    const email =
      this.configService.get<string>('RESEND_FROM') ||
      this.configService.get<string>('SMTP_FROM') ||
      // Safe default for dev: Resend's onboarding address delivers to verified
      // test recipients so new projects work without domain verification.
      'onboarding@resend.dev';
    return { name, email };
  }

  /**
   * Sends an email. It is saved first, so that neither a lost connection nor a
   * restart loses it: `EmailRetryService` goes on with whatever is left.
   */
  async sendEmail(options: SendEmailOptions, waiting: Waiting = {}): Result {
    // Subjects can hold one-time codes, which do not belong in a log.
    this.logger.log(`Email "${options.subject.replace(/\d{4,}/g, '****')}" to ${options.to}`);
    if (!this.isConfigured) return this.notSetUp(options);
    const row = await this.keep(options, waiting);
    if (waiting.notNow) return { success: true, queued: true };
    return this.attempt(row, options);
  }

  /** For senders that keep their own list. The same key never becomes a second email. */
  async sendOnce(options: SendEmailOptions, key: string): Result {
    if (!this.isConfigured) {
      const result = this.notSetUp(options);
      return { ...result, later: !result.success };
    }
    const { refused, ...result } = await this.deliver(options, key);
    return { ...result, later: !result.success && !refused };
  }

  /** One try with a saved email, which then goes, waits or is given up. */
  async attempt(row: OutgoingEmail, options: SendEmailOptions): Result {
    const { refused, ...result } = await this.deliver(options, row.id);
    if (result.success) {
      await this.outgoing.delete(row.id);
      return result;
    }
    if (refused) {
      await this.giveUp(row, result.error);
      return result;
    }
    const wait = WAIT_SECONDS[row.attempts] ?? WAIT_LONGEST_SECONDS;
    const nextTryAt = new Date(Math.min(Date.now() + wait * 1000, row.keepUntil.getTime()));
    await this.outgoing.update(row.id, { attempts: row.attempts + 1, nextTryAt, error: result.error });
    return { success: true, queued: true, error: result.error };
  }

  async giveUp({ id, attempts }: OutgoingEmail, error: string): Promise<void> {
    await this.outgoing.update(id, { lost: true, attempts: attempts + 1, error });
  }

  /** Nothing when the server's secret has changed since. */
  open(row: OutgoingEmail): SendEmailOptions | undefined {
    const content = unseal(row.content);
    return content ? JSON.parse(content) : undefined;
  }

  /** How many of a company's emails wait for another try, and why. */
  async waiting(tenantId: string): Promise<{ count: number; error?: string }> {
    const [rows, count] = await this.outgoing
      .createQueryBuilder('email')
      .where('email.tenantId = :tenantId AND NOT email.lost', { tenantId })
      .andWhere(`(email.attempts > 0 OR email.createdAt < now() - interval '1 minute')`)
      .orderBy('email.error', 'ASC', 'NULLS LAST')
      .take(1)
      .getManyAndCount();
    return { count, error: rows[0]?.error || undefined };
  }

  private get outgoing() {
    return this.dataSource.getRepository(OutgoingEmail);
  }

  private async keep(
    options: SendEmailOptions,
    { tenantId, teammate, quiet, topic, until, notNow }: Waiting,
  ): Promise<OutgoingEmail> {
    if (topic) await this.outgoing.delete({ to: options.to, topic });
    return this.outgoing.save(
      this.outgoing.create({
        tenantId,
        to: options.to,
        topic,
        teammate,
        quiet,
        content: seal(JSON.stringify(options)),
        nextTryAt: new Date(Date.now() + (notNow ? 0 : SENDING_MS)),
        keepUntil: until || new Date(Date.now() + KEEP_MS),
      }),
    );
  }

  private notSetUp(options: SendEmailOptions): SendResult {
    if (process.env.NODE_ENV === 'production') {
      this.logger.error('Email not sent: no provider is configured');
      return { success: false, error: 'Email is not set up on this server' };
    }
    this.logger.warn('Email not sent (no provider configured). Content:');
    this.logger.debug(`Subject: ${options.subject}`);
    this.logger.debug(`HTML: ${options.html?.substring(0, 500)}...`);
    return { success: true, messageId: 'dev-mode-no-send' };
  }

  /** `refused`: the provider does not want this very email, so trying again is useless. */
  private async deliver(options: SendEmailOptions, key: string): Promise<SendResult & { refused?: boolean }> {
    const sender = this.getSender();
    if (options.onBehalfOf) sender.name = `${plainName(options.onBehalfOf)} via ${sender.name}`;
    const { to, subject, html, text } = options;
    const headers = {
      'X-Mailer': 'Workeon/1.0',
      'Auto-Submitted': 'auto-generated',
      ...referenceHeaders(options),
      ...unsubscribeHeaders(options),
    };
    const replyTo = options.replyTo || sender.email;
    try {
      if (this.provider === 'resend') {
        if (MADE_UP.test(to)) {
          this.logger.warn(`Not sent: ${to} is a made-up address`);
          return { success: true, messageId: 'made-up-address' };
        }
        const { data, error } = await this.resend.emails.send(
          { from: `${sender.name} <${sender.email}>`, to, subject, html, text, replyTo, headers },
          // With another sender address it counts as another email.
          { idempotencyKey: `${key}/${sender.email}` },
        );
        if (error) {
          this.logger.error(`❌ Resend send failed: ${error.message}`);
          const refused = [400, 422].includes(error.statusCode) && error.name !== 'invalid_from_address';
          return { success: false, error: error.message, refused };
        }
        this.logger.log(`✅ Email sent via Resend: ${data?.id}`);
        return { success: true, messageId: data?.id };
      }
      const { messageId } = await this.transporter.sendMail({
        from: `"${sender.name}" <${sender.email}>`,
        to,
        subject,
        text,
        html,
        replyTo,
        // Envelope (MAIL FROM) matches header From so SPF aligns.
        envelope: { from: sender.email, to },
        // From our sending domain, and the same again on a second try.
        messageId: `<${options.reference ? `${options.reference}.` : ''}${key}@${sender.email.split('@')[1]}>`,
        date: new Date(),
        headers,
      });
      this.logger.log(`✅ Email sent: ${messageId}`);
      return { success: true, messageId };
    } catch (error: any) {
      this.logger.error(`❌ Failed to send email: ${error.message}`);
      // A wrong password or sender is a matter of settings, and can be put right.
      const settings = error.code === 'EAUTH' || error.command === 'MAIL FROM';
      return { success: false, error: error.message, refused: error.responseCode >= 500 && !settings };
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
    if (threadId) return { replyTo: mailbox.user, reference: `workeon.t.${threadId}` };
    const user = await manager.findOneBy(User, { tenantId, email });
    return user ? { replyTo: mailbox.user, reference: `workeon.u.${user.id}` } : { replyTo: email };
  }

  /** False in development without credentials, where messages are only logged. */
  isReady(): boolean {
    return this.isConfigured;
  }

  // ---- From Workeon, to teammates and about logins ------------------------------------

  sendOTP(email: string, userName: string, otpCode: string, expiryMinutes = 10): Result {
    return this.send(email, templates.otp({ userName, otpCode, expiryMinutes }), {
      topic: 'code',
      until: inMinutes(expiryMinutes),
    });
  }

  sendInvitation(email: string, data: Data<typeof templates.invitation>, inviter: Answers): Result {
    const { tenantId, email: teammate } = inviter;
    return this.send(email, templates.invitation(data), { fromPlatform: true, tenantId, teammate, topic: 'invitation' });
  }

  sendWelcomeRecruiter(email: string, userName: string, dashboardUrl: string): Result {
    return this.send(email, templates.welcomeRecruiter({ userName, dashboardUrl }));
  }

  /** For events without an email of their own. */
  sendNotice(to: string, { path, ...notice }: { title: string; body: string; path: string; action: string }): Result {
    const url = `${process.env.FRONTEND_URL || 'http://localhost:3000'}${path}`;
    return this.send(to, templates.notice({ ...notice, url }));
  }

  // ---- From the hiring company --------------------------------------------------------

  sendWelcomeCandidate(email: string, data: Data<typeof templates.welcomeCandidate>, tenantId: string): Result {
    return this.send(email, templates.welcomeCandidate(data), { tenantId, quiet: true });
  }

  sendPasswordReset(email: string, userName: string, resetLink: string, tenantId: string, expiryHours = 1): Result {
    return this.send(email, templates.passwordReset({ userName, resetLink, expiryHours }), {
      tenantId,
      quiet: true,
      topic: 'password',
      until: inMinutes(expiryHours * 60),
    });
  }

  sendApplicationSubmitted(email: string, data: Data<typeof templates.applicationSubmitted>, tenantId: string): Result {
    return this.send(email, templates.applicationSubmitted(data), { tenantId });
  }

  sendApplicationStatusUpdate(email: string, data: Data<typeof templates.applicationStatusUpdate>, tenantId: string): Result {
    return this.send(email, templates.applicationStatusUpdate(data), { tenantId });
  }

  sendInterviewScheduled(
    email: string,
    data: Omit<Data<typeof templates.interviewScheduled>, 'canReply'>,
    interview: AboutInterview,
    answers: Answers,
  ): Result {
    return this.send(email, templates.interviewScheduled({ ...data, canReply: true }), { answers, ...about(interview) });
  }

  sendInterviewReminder(
    email: string,
    data: Omit<Data<typeof templates.interviewReminder>, 'canReply'>,
    interview: AboutInterview & { tenantId: string },
    answers?: Answers,
  ): Result {
    return this.send(email, templates.interviewReminder({ ...data, canReply: !!answers }), {
      tenantId: interview.tenantId,
      answers,
      ...about(interview),
    });
  }

  sendInterviewCancelled(
    email: string,
    data: Data<typeof templates.interviewCancelled>,
    interview: AboutInterview,
    answers: Answers,
  ): Result {
    return this.send(email, templates.interviewCancelled(data), { answers, ...about(interview) });
  }

  sendNewMessageNotification(email: string, data: Data<typeof templates.newMessage>, answers: Answers): Result {
    return this.send(email, templates.newMessage(data), { answers });
  }

  sendOfferLetter(email: string, data: Data<typeof templates.offerLetter>, answers: Answers): Result {
    return this.send(email, templates.offerLetter(data), { answers });
  }

  /** The team's own words, to several people. Each gets a link to stop such emails. */
  sendLetter(
    email: string,
    data: Data<typeof templates.letter>,
    options: { tenantId: string; unsubscribeUrl: string; answers?: Answers; notNow?: boolean; onceAs?: string },
  ): Result {
    return this.send(email, templates.letter(data), options);
  }

  private async send(to: string, template: templates.Email, options: Sending = {}): Result {
    const { answers, unsubscribeUrl, onceAs, fromPlatform, ...waiting } = options;
    const tenantId = waiting.tenantId ?? answers?.tenantId;
    const [back, brand] = await Promise.all([
      answers && this.answers(answers),
      tenantId && !fromPlatform ? this.brand(tenantId) : undefined,
    ]);
    const content = await templates.compose(template, brand, { unsubscribeUrl, answerLine: back?.reference && ANSWER_LINE });
    const email = { to, ...content, ...back, unsubscribeUrl, onBehalfOf: brand?.name };
    if (onceAs) return this.sendOnce(email, onceAs);
    return this.sendEmail(email, { teammate: answers?.email, ...waiting, tenantId });
  }

  private async brand(tenantId: string): Promise<templates.Brand | undefined> {
    const tenant = await this.dataSource.manager.findOneBy(Tenant, { id: tenantId });
    return tenant && { name: tenant.settings?.brandName || tenant.name, logoUrl: tenant.settings?.brandLogoUrl };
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
