import { BadRequestException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApplicationForm, FormField, FormSettings } from '../database/entities/application-form.entity';
import { FormSubmission, SubmissionData, SubmissionStatus } from '../database/entities/form-submission.entity';
import { Job, JobStatus } from '../database/entities/job.entity';
import { ApplicationStatus } from '../database/entities/application.entity';
import { CandidateUser } from '../database/entities/candidate-user.entity';
import { ApplicationsService } from '../applications/applications.service';
import { AuthUser } from '../auth/decorators/current-user.decorator';
import { FilesService, ResumeUploadDto } from '../files/files.service';
import { ApplyDto } from './candidate-portal.dto';

export interface CreateFormDto {
  title: string;
  description?: string;
  jobId?: string;
  fields?: FormField[];
  settings?: Partial<FormSettings>;
  welcomeMessage?: string;
  thankYouMessage?: string;
  tenantId: string;
}

export interface FormSubmissionInput {
  slug: string;
  data: SubmissionData;
  resume?: ResumeUploadDto;
  coverLetter?: string;
  source?: string;
  candidateUserId?: string;
  ipAddress?: string;
  userAgent?: string;
}

const isBlank = (value: unknown) =>
  value === undefined || value === null || value === '' || value === false ||
  (Array.isArray(value) && value.length === 0);

@Injectable()
export class RecruitmentFormsService {
  private readonly logger = new Logger(RecruitmentFormsService.name);

  constructor(
    @InjectRepository(ApplicationForm)
    private formRepository: Repository<ApplicationForm>,
    @InjectRepository(FormSubmission)
    private submissionRepository: Repository<FormSubmission>,
    @InjectRepository(Job)
    private jobRepository: Repository<Job>,
    private applications: ApplicationsService,
    private files: FilesService,
  ) {}

  /**
   * Create a new application form
   */
  async createForm(dto: CreateFormDto): Promise<ApplicationForm> {
    // Generate unique slug from title
    const baseSlug = this.generateSlug(dto.title);
    let slug = baseSlug;
    let counter = 1;

    // Ensure slug is unique
    while (await this.formRepository.findOne({ where: { slug } })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    // Validate job exists if jobId provided
    if (dto.jobId) {
      const job = await this.jobRepository.findOne({
        where: { id: dto.jobId, tenantId: dto.tenantId },
      });
      if (!job) {
        throw new NotFoundException('Job not found');
      }
    }

    const defaultSettings: FormSettings = {
      allowMultipleSubmissions: false,
      requireLogin: false,
      showOtherJobs: true,
      autoSendConfirmationEmail: true,
      collectResume: true,
      collectCoverLetter: false,
    };

    const form = this.formRepository.create({
      title: dto.title,
      description: dto.description,
      jobId: dto.jobId,
      fields: this.withContactFields(dto.fields || []),
      settings: { ...defaultSettings, ...dto.settings },
      slug,
      welcomeMessage: dto.welcomeMessage,
      thankYouMessage: dto.thankYouMessage,
      tenantId: dto.tenantId,
    });

    const savedForm = await this.formRepository.save(form);
    if (dto.jobId) {
      await this.jobRepository.update(dto.jobId, { applicationFormId: savedForm.id });
    }
    this.logger.log(`Created application form: ${savedForm.id} (${savedForm.slug})`);

    return savedForm;
  }

  /** What an applicant may see. The job is included so a closed one can say so. */
  async getPublicForm(slug: string) {
    const form = await this.findOpen(slug);
    return {
      id: form.id,
      slug: form.slug,
      title: form.title,
      description: form.description,
      fields: form.fields,
      settings: form.settings,
      welcomeMessage: form.welcomeMessage,
      thankYouMessage: form.thankYouMessage,
      tenantId: form.tenantId,
      acceptingApplications: !form.job || form.job.status === JobStatus.POSTED,
      job: form.job && {
        id: form.job.id,
        title: form.job.title,
        description: form.job.description,
        requirements: form.job.requirements,
        skills: form.job.skills,
        location: form.job.location,
        department: form.job.department,
        employmentType: form.job.employmentType,
        workModel: form.job.workModel,
        salaryMin: form.job.salaryMin,
        salaryMax: form.job.salaryMax,
        currency: form.job.currency,
        company: await this.applications.companyName(form.job),
      },
    };
  }

  async getPublicFormForJob(jobId: string) {
    const job = await this.jobRepository.findOneBy({ id: jobId, status: JobStatus.POSTED });
    if (!job) throw new NotFoundException('This job is not open');
    return this.getPublicForm((await this.ensureFormForJob(job)).slug);
  }

  /** The job's live form, made from the company template when there is none. */
  async ensureFormForJob(job: Job): Promise<ApplicationForm> {
    const current =
      job.applicationFormId &&
      (await this.formRepository.findOneBy({ id: job.applicationFormId, isActive: true }));
    if (current) return current;
    // Two people may open the page for the first time at the same moment.
    const running = this.creating.get(job.id) || this.createOnce(job);
    this.creating.set(job.id, running);
    return running.finally(() => this.creating.delete(job.id));
  }

  private readonly creating = new Map<string, Promise<ApplicationForm>>();

  private async createOnce(job: Job): Promise<ApplicationForm> {
    try {
      return await this.createFormForJob(job.tenantId, job.id);
    } catch (error) {
      // Another server was faster, with this form or with the company template it copies.
      if (error.code !== '23505') throw error;
      const { applicationFormId } = await this.jobRepository.findOneByOrFail({ id: job.id });
      const made = applicationFormId && (await this.formRepository.findOneBy({ id: applicationFormId }));
      return made || this.createFormForJob(job.tenantId, job.id);
    }
  }

  async requireForm(id: string, tenantId: string): Promise<ApplicationForm> {
    const form = await this.formRepository.findOne({ where: { id, tenantId }, relations: { job: true } });
    if (!form) throw new NotFoundException('Form not found');
    return form;
  }

  private async findOpen(slug: string): Promise<ApplicationForm> {
    const form = await this.formRepository.findOne({
      where: { slug, isActive: true },
      relations: { job: true },
    });
    if (!form) throw new NotFoundException('Application form not found');
    return form;
  }

  /**
   * Get all forms for a tenant
   */
  async getForms(tenantId: string): Promise<ApplicationForm[]> {
    return this.formRepository.find({
      where: { tenantId },
      relations: ['job'],
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Update application form
   */
  async updateForm(
    formId: string,
    tenantId: string,
    updates: Partial<CreateFormDto> & { isActive?: boolean },
  ): Promise<ApplicationForm> {
    const form = await this.formRepository.findOne({
      where: { id: formId, tenantId },
    });

    if (!form) {
      throw new NotFoundException('Form not found');
    }

    // The slug stays: it is in links that were already shared.
    if (updates.title) form.title = updates.title;
    if (updates.isActive !== undefined) form.isActive = updates.isActive;
    if (updates.description !== undefined) form.description = updates.description;
    if (updates.fields) form.fields = this.withContactFields(updates.fields);
    if (updates.settings) form.settings = { ...form.settings, ...updates.settings };
    if (updates.welcomeMessage !== undefined) form.welcomeMessage = updates.welcomeMessage;
    if (updates.thankYouMessage !== undefined) form.thankYouMessage = updates.thankYouMessage;

    return this.formRepository.save(form);
  }

  /**
   * Delete/deactivate form
   */
  async deleteForm(formId: string, tenantId: string): Promise<void> {
    const form = await this.formRepository.findOne({
      where: { id: formId, tenantId },
    });

    if (!form) {
      throw new NotFoundException('Form not found');
    }

    form.isActive = false;
    await this.formRepository.save(form);

    this.logger.log(`Deactivated form: ${formId}`);
  }

  /** Applying signed in without a file sends the resume from the profile. */
  private async profileResume({ id, tenantId, resumeUrl }: CandidateUser) {
    const fileId = resumeUrl?.match(/^\/files\/([\w-]+)$/)?.[1];
    const file = fileId && (await this.files.open(fileId, { tenantId, candidateUserId: id }).catch(() => null));
    return file && { fileName: file.name, contentBase64: file.content.toString('base64') };
  }

  /** One path for every applicant, from the public link or the portal. */
  async submitForm(input: FormSubmissionInput) {
    const form = await this.findOpen(input.slug);
    const account =
      input.candidateUserId &&
      (await this.formRepository.manager.findOneBy(CandidateUser, {
        id: input.candidateUserId,
        tenantId: form.tenantId,
      }));
    if (form.settings?.requireLogin && !account) {
      throw new UnauthorizedException('Sign in to apply for this position');
    }

    const resume = input.resume || (account && form.settings?.collectResume !== false && (await this.profileResume(account)));
    const data = this.validateAnswers(form.fields, input.data, !!resume);
    const person = this.personFrom(form.fields, data);
    // A signed-in candidate applies as themselves, whatever the form says.
    if (account) person.email = account.email;
    if (!person.email) throw new BadRequestException('An email address is required');

    if (form.job) {
      await this.applications.submit({
        job: form.job,
        formId: form.id,
        person: person as typeof person & { email: string },
        answers: data,
        coverLetter: input.coverLetter,
        resume,
        candidateUserId: account?.id,
        source: input.source?.toLowerCase(),
      });
    } else {
      await this.submissionRepository.save(
        this.submissionRepository.create({
          formId: form.id,
          candidateUserId: account?.id,
          data,
          coverLetter: input.coverLetter,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          tenantId: form.tenantId,
        }),
      );
    }
    await this.formRepository.increment({ id: form.id }, 'submissionCount', 1);
    return {
      success: true,
      message: form.thankYouMessage || 'Your application has been submitted.',
    };
  }

  async applyToJob(user: AuthUser, dto: ApplyDto) {
    const job = await this.jobRepository.findOneBy({
      id: dto.jobId,
      tenantId: user.tenantId,
      status: JobStatus.POSTED,
    });
    if (!job) throw new NotFoundException('This job is not open');
    const { slug } = await this.ensureFormForJob(job);
    return this.submitForm({
      slug,
      data: dto.formData,
      coverLetter: dto.coverLetter,
      resume: dto.resume,
      candidateUserId: user.userId,
    });
  }

  /**
   * Get form submissions
   */
  async getSubmissions(
    formId: string,
    tenantId: string,
    filters?: {
      status?: SubmissionStatus;
      startDate?: Date;
      endDate?: Date;
    },
  ): Promise<FormSubmission[]> {
    const query = this.submissionRepository
      .createQueryBuilder('submission')
      .leftJoinAndSelect('submission.candidateUser', 'candidateUser')
      .leftJoinAndSelect('submission.application', 'application')
      .leftJoinAndSelect('application.candidate', 'candidate')
      .where('submission.formId = :formId', { formId })
      .andWhere('submission.tenantId = :tenantId', { tenantId });

    if (filters?.status) {
      query.andWhere('submission.status = :status', { status: filters.status });
    }

    if (filters?.startDate) {
      query.andWhere('submission.createdAt >= :startDate', { startDate: filters.startDate });
    }

    if (filters?.endDate) {
      query.andWhere('submission.createdAt <= :endDate', { endDate: filters.endDate });
    }

    query.orderBy('submission.createdAt', 'DESC');

    return query.getMany();
  }

  /**
   * Update submission status
   */
  async updateSubmissionStatus(
    submissionId: string,
    tenantId: string,
    status: SubmissionStatus,
    reviewerNotes?: string,
  ): Promise<FormSubmission> {
    const submission = await this.submissionRepository.findOne({
      where: { id: submissionId, tenantId },
      relations: ['application'],
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    if (reviewerNotes !== undefined) submission.reviewerNotes = reviewerNotes;

    if (submission.applicationId) {
      // Moves this submission along with the application.
      await this.applications.changeStatus(
        submission.applicationId,
        tenantId,
        this.mapSubmissionStatusToApplicationStatus(status),
      );
    }
    submission.status = status;
    delete submission.application;
    return this.submissionRepository.save(submission);
  }

  /**
   * Get form analytics
   */
  async getFormAnalytics(formId: string, tenantId: string): Promise<any> {
    const form = await this.formRepository.findOne({
      where: { id: formId, tenantId },
    });

    if (!form) {
      throw new NotFoundException('Form not found');
    }

    const submissions = await this.submissionRepository.find({
      where: { formId, tenantId },
      relations: { application: true },
      order: { createdAt: 'DESC' },
    });

    const statusCounts = submissions.reduce((acc, sub) => {
      acc[sub.status] = (acc[sub.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const scores = submissions.map((s) => Number(s.application?.matchScore)).filter((n) => n > 0);
    const avgMatchScore = scores.reduce((sum, n) => sum + n, 0) / (scores.length || 1);

    return {
      totalSubmissions: form.submissionCount,
      statusBreakdown: statusCounts,
      averageMatchScore: avgMatchScore || 0,
      conversionRate: form.submissionCount > 0
        ? ((statusCounts[SubmissionStatus.ACCEPTED] || 0) / form.submissionCount) * 100
        : 0,
      recentSubmissions: submissions.slice(0, 10),
    };
  }

  /**
   * Private helper methods
   */
  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  /** Checks answers against the form and drops anything the form does not ask. */
  private validateAnswers(fields: FormField[], data: SubmissionData, hasResume: boolean): SubmissionData {
    const answers: SubmissionData = {};
    const fail = (field: FormField, problem: string): never => {
      throw new BadRequestException(field.validation?.message || `"${field.label}" ${problem}`);
    };
    for (const field of fields || []) {
      const value = data[field.id];
      if (field.type === 'file') {
        if (field.required && !hasResume) fail(field, 'is required');
        continue;
      }
      if (isBlank(value)) {
        if (field.required) fail(field, 'is required');
        continue;
      }
      if (field.type === 'multiselect') {
        const chosen = Array.isArray(value) ? value : [value];
        if (chosen.some((v) => !field.options?.includes(v))) fail(field, 'has an unknown option');
      } else if (field.type === 'select' || field.type === 'radio') {
        if (!field.options?.includes(value)) fail(field, 'has an unknown option');
      } else if (field.type === 'number') {
        const n = Number(value);
        const { min, max } = field.validation || {};
        if (Number.isNaN(n)) fail(field, 'must be a number');
        if (min != null && n < min) fail(field, `must be at least ${min}`);
        if (max != null && n > max) fail(field, `must be at most ${max}`);
      } else if (typeof value === 'object') {
        fail(field, 'has an invalid answer');
      } else if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        fail(field, 'must be a valid email address');
      } else if (field.type === 'phone' && !/^\+?[\d\s().-]{5,25}$/.test(value)) {
        fail(field, 'must be a valid phone number');
      } else if (String(value).length > 10000) {
        fail(field, 'is too long');
      }
      answers[field.id] = value;
    }
    return answers;
  }

  /** Name and email are needed to file an application, so every form asks for them. */
  private withContactFields(fields: FormField[]): FormField[] {
    const has = (test: (f: FormField) => boolean) => fields.some(test);
    const missing = RecruitmentFormsService.DEFAULT_FIELDS.filter(
      (f) =>
        (f.id === 'email' && !has((x) => x.type === 'email')) ||
        ((f.id === 'firstName' || f.id === 'lastName') &&
          !has((x) => x.id === f.id || /name/i.test(x.label))),
    );
    return [...missing, ...fields].map((field, i) => ({ ...field, order: i + 1 }));
  }

  private personFrom(fields: FormField[], data: SubmissionData) {
    const answer = (test: (f: FormField, label: string) => boolean): string | undefined => {
      const field = fields.find((f) => test(f, f.label.toLowerCase()) && !isBlank(data[f.id]));
      return field && String(data[field.id]).trim();
    };
    const first = answer((f, label) => f.id === 'firstName' || label.includes('first name'));
    const last = answer((f, label) => f.id === 'lastName' || label.includes('last name'));
    const full = answer((f, label) => f.id === 'fullName' || /^(full |your )?name$/.test(label));
    const [head, ...rest] = (full || '').split(/\s+/);
    return {
      email: answer((f) => f.type === 'email'),
      firstName: first || head || 'Unknown',
      lastName: last || rest.join(' '),
      phone: answer((f, label) => f.type === 'phone' || label.includes('phone')),
      location: answer((f, label) => label.includes('location') || label.includes('city')),
    };
  }

  /**
   * Workday-style default application fields. Seeded per tenant on first access.
   */
  static DEFAULT_FIELDS: FormField[] = [
    { id: 'firstName', label: 'First name', type: 'text', required: true, order: 1 },
    { id: 'lastName', label: 'Last name', type: 'text', required: true, order: 2 },
    { id: 'email', label: 'Email', type: 'email', required: true, order: 3 },
    { id: 'phone', label: 'Phone', type: 'phone', required: false, order: 4 },
    { id: 'location', label: 'Current location', type: 'text', required: false, order: 5 },
    { id: 'linkedinUrl', label: 'LinkedIn', type: 'text', required: false, order: 6 },
    { id: 'yearsExperience', label: 'Years of experience', type: 'number', required: true, order: 7 },
    {
      id: 'workAuthorization',
      label: 'Are you authorized to work in the country of the job?',
      type: 'select',
      required: true,
      options: ['Yes', 'No', 'Require sponsorship'],
      order: 8,
    },
    {
      id: 'relocate',
      label: 'Are you willing to relocate?',
      type: 'select',
      required: false,
      options: ['Yes', 'No', 'Remote only'],
      order: 9,
    },
    { id: 'coverLetter', label: 'Cover letter', type: 'textarea', required: false, order: 10 },
  ];

  /**
   * Return the tenant's default form template, creating it on first call.
   */
  async getOrCreateDefaultTemplate(tenantId: string): Promise<ApplicationForm> {
    const existing = await this.formRepository.findOne({
      where: { tenantId, isTemplate: true, isDefault: true },
    });
    if (existing) return existing;

    const baseSlug = `__template-default-${tenantId.slice(0, 8)}`;
    const form = this.formRepository.create({
      tenantId,
      title: 'Default Application Form',
      description: 'Company-wide default template (Workday-style core fields).',
      fields: [...RecruitmentFormsService.DEFAULT_FIELDS],
      settings: {
        allowMultipleSubmissions: false,
        requireLogin: false,
        showOtherJobs: true,
        autoSendConfirmationEmail: true,
        collectResume: true,
        collectCoverLetter: false,
      },
      slug: baseSlug,
      isTemplate: true,
      isDefault: true,
      isActive: false,
    });
    return this.formRepository.save(form);
  }

  /**
   * Attach an application form to a job by cloning the tenant default and
   * appending extra (role-specific) fields. Creates a new form per job.
   */
  async createFormForJob(
    tenantId: string,
    jobId: string,
    extraFields: FormField[] = [],
    overrides: Partial<{
      title: string;
      welcomeMessage: string;
      thankYouMessage: string;
      collectResume: boolean;
      collectCoverLetter: boolean;
    }> = {},
  ): Promise<ApplicationForm> {
    const job = await this.jobRepository.findOne({ where: { id: jobId, tenantId } });
    if (!job) throw new NotFoundException('Job not found');

    const template = await this.getOrCreateDefaultTemplate(tenantId);

    const nextOrder = (template.fields?.length || 0) + 1;
    const merged: FormField[] = [
      ...template.fields,
      ...extraFields.map((f, i) => ({ ...f, order: f.order ?? nextOrder + i })),
    ];

    const baseSlug = this.generateSlug(
      overrides.title || `${job.title}-${job.id.slice(0, 6)}`,
    );
    let slug = baseSlug;
    let counter = 1;
    while (await this.formRepository.findOne({ where: { slug } })) {
      slug = `${baseSlug}-${counter++}`;
    }

    const form = this.formRepository.create({
      tenantId,
      title: overrides.title || `${job.title} Application`,
      description: `Application form for ${job.title}`,
      jobId,
      fields: merged,
      settings: {
        allowMultipleSubmissions: false,
        requireLogin: false,
        showOtherJobs: true,
        autoSendConfirmationEmail: true,
        collectResume: overrides.collectResume ?? true,
        collectCoverLetter: overrides.collectCoverLetter ?? false,
      },
      slug,
      isTemplate: false,
      isDefault: false,
      welcomeMessage: overrides.welcomeMessage,
      thankYouMessage: overrides.thankYouMessage,
      isActive: true,
    });

    const saved = await this.formRepository.save(form);

    // Link back on the job
    job.applicationFormId = saved.id;
    await this.jobRepository.save(job);

    return saved;
  }

  private mapSubmissionStatusToApplicationStatus(status: SubmissionStatus): ApplicationStatus {
    const map: Record<SubmissionStatus, ApplicationStatus> = {
      [SubmissionStatus.SUBMITTED]: ApplicationStatus.APPLIED,
      [SubmissionStatus.UNDER_REVIEW]: ApplicationStatus.SCREENING,
      [SubmissionStatus.SHORTLISTED]: ApplicationStatus.SHORTLISTED,
      [SubmissionStatus.REJECTED]: ApplicationStatus.REJECTED,
      [SubmissionStatus.INTERVIEW_SCHEDULED]: ApplicationStatus.INTERVIEW,
      [SubmissionStatus.OFFER]: ApplicationStatus.OFFER,
      [SubmissionStatus.ACCEPTED]: ApplicationStatus.HIRED,
      [SubmissionStatus.DECLINED]: ApplicationStatus.WITHDRAWN,
    };

    return map[status];
  }
}
