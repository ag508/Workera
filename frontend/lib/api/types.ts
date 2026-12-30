/** Shapes the backend returns. Dates travel as ISO strings. */

export type Role = 'admin' | 'recruiter' | 'hiring_manager' | 'viewer';
export type ApproverRole = 'HRBP' | 'FINANCE' | 'DEPT_HEAD' | 'EXECUTIVE';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  approvalRoles: ApproverRole[] | null;
  isActive: boolean;
  jobTitle: string | null;
  phone?: string | null;
  companyName?: string | null;
  companyWebsite?: string | null;
  companySize?: string | null;
  industry?: string | null;
  onboardingCompleted?: boolean;
  tenantId?: string;
  createdAt: string;
}

export interface Company {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  logoUrl: string | null;
}

export type JobStatus = 'draft' | 'posted' | 'closed';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern' | 'temporary';

export interface JobFields {
  title: string;
  description?: string;
  location?: string | null;
  department?: string | null;
  workModel?: string | null;
  employmentType?: EmploymentType;
  salary?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string | null;
  experienceMinYears?: number | null;
  experienceMaxYears?: number | null;
  requirements?: string[] | null;
  skills?: string[] | null;
}

export interface Job extends JobFields {
  id: string;
  description: string;
  company: string | null;
  status: JobStatus;
  channels: string[] | null;
  viewCount: number;
  requisitionId: string | null;
  postedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  applicantCount?: number;
}

export interface PublicJob extends Job {
  place: { city?: string; state?: string; country?: string };
}

export interface JobBoard {
  id: string;
  name: string;
  via: 'api' | 'page' | 'feed' | 'hand';
  needs: 'nothing' | 'registration' | 'approval' | 'account';
  contact?: string;
  on: boolean;
  auto: boolean;
  channel: string | null;
  companyId: string | null;
  hasToken: boolean;
  feedUrl: string | null;
  openedAt: string | null;
}
export interface JobBoardOverview { country: string | null; reachable: boolean; boards: JobBoard[] }
export interface JobOnBoard {
  board: string;
  name: string;
  via: JobBoard['via'];
  chosen: boolean;
  stillThere: boolean;
  status: 'working' | 'listed' | 'live' | 'failed' | 'removed' | null;
  error: string | null;
  retryAt: string | null;
  url: string | null;
  updatedAt: string | null;
  openedAt: string | null;
}
export interface Mailbox { on: boolean; host: string; user: string; checkedAt: string | null; error: string | null }
export interface WaitingApplication {
  id: string;
  board: string;
  boardName: string | null;
  reason: string;
  subject: string | null;
  person: { firstName?: string; lastName?: string; email?: string; phone?: string } | null;
  jobId: string | null;
  fileUrl: string | null;
  createdAt: string;
}

export type Stage = 'applied' | 'screening' | 'shortlisted' | 'interview' | 'offer' | 'hired';
export type ApplicationStatus = Stage | 'rejected' | 'withdrawn';

export interface Offer {
  compensation: string;
  startDate: string;
  responseDeadline: string;
  benefits?: string;
  sentAt: string;
  sentBy: string;
  response?: 'accepted' | 'declined';
  respondedAt?: string;
}

export interface Resume {
  id: string;
  rawText: string;
  summary: string | null;
  experience: { company: string; position: string; startDate: string; endDate: string; description: string }[] | null;
  education: { institution: string; degree: string; field: string; year: string }[] | null;
  skills: string[] | null;
  fileUrl: string | null;
  createdAt: string;
}

export interface Candidate {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  location: string | null;
  skills: string[] | null;
  tags: string[] | null;
  emailOptOut: boolean;
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
  createdAt: string;
  resumes?: Resume[];
  applications?: Application[];
}

export interface Application {
  id: string;
  jobId: string;
  candidateId: string;
  status: ApplicationStatus;
  stageReached: number;
  hiredAt: string | null;
  source: string;
  matchScore: number | null;
  aiAnalysis: { strengths?: string[]; gaps?: string[]; recommendation?: string } | null;
  offer: Offer | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  job: Job;
  candidate: Candidate;
}

export interface ApplicationDetail extends Application {
  interviews: Interview[];
  answers: Record<string, unknown> | null;
  coverLetter: string | null;
}

export type InterviewStatus = 'scheduled' | 'confirmed' | 'completed' | 'cancelled' | 'rescheduled';
export type InterviewType = 'phone' | 'video' | 'in-person' | 'technical' | 'hr' | 'final';

export interface Feedback {
  rating?: number;
  strengths?: string[];
  concerns?: string[];
  recommendation?: string;
  comments?: string;
}

export interface Interview {
  id: string;
  applicationId: string;
  title: string;
  type: InterviewType;
  status: InterviewStatus;
  scheduledAt: string;
  timezone: string | null;
  durationMinutes: number;
  meetingLink: string | null;
  videoPlatform: string | null;
  location: string | null;
  notes: string | null;
  interviewerId: string | null;
  interviewer?: Pick<User, 'id' | 'firstName' | 'lastName' | 'email'> | null;
  feedback: Feedback | null;
  application?: Application;
}

export interface Message {
  id: string;
  senderName: string;
  senderEmail: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  content: string;
  preview: string | null;
  unread: boolean;
  starred: boolean;
  archived: boolean;
  candidateId: string | null;
  jobTitle: string | null;
  createdAt: string;
  replies: Message[];
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  description: string;
  isRead: boolean;
  link: string | null;
  createdAt: string;
}

export interface Activity {
  id: string;
  activityType: string;
  actorName: string | null;
  actorEmail: string | null;
  entityType: string;
  entityId: string;
  description: string;
  createdAt: string;
}

// ---- Requisitions ----------------------------------------------------------------

export type RequisitionStatus =
  | 'DRAFT' | 'SUBMITTED' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'POSTED'
  | 'ACTIVE_HIRING' | 'FILLED' | 'CANCELLED' | 'ON_HOLD' | 'CLOSED';
export type Priority = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
export type RequisitionAction = 'submit' | 'revise' | 'post' | 'fill' | 'hold' | 'resume' | 'cancel';
export type Decision = 'APPROVE' | 'REJECT' | 'SEND_BACK' | 'DELEGATE';

export interface NamedRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}
export interface BusinessUnit extends NamedRecord { headUserId: string | null; hrbpUserId: string | null }
export interface Department extends NamedRecord { businessUnitId: string; headUserId: string | null }
export interface Location extends NamedRecord { city: string | null; country: string | null }
export interface JobGrade extends NamedRecord { level: number; salaryMin: number; salaryMax: number; salaryMid: number; currency: string }
export interface CostCenter extends NamedRecord {
  budgetAmount: number; usedAmount: number; reservedAmount: number; currency: string; fiscalYear: number;
}
export interface ApprovalRule extends NamedRecord {
  conditionType: string; conditions: Record<string, unknown> | null; approverRole: ApproverRole; approvalLevel: number;
}

export interface RequisitionFields {
  jobTitle: string;
  requisitionType: string;
  priority: Priority;
  departmentId: string;
  locationId: string;
  jobGradeId: string;
  costCenterId: string;
  hiringManagerId: string;
  recruiterId: string | null;
  employmentType: string;
  workModel: string;
  headcount: number;
  salaryMin: number;
  salaryMax: number;
  currency: string;
  targetStartDate: string;
  jobDescription: string | null;
  skills: string[] | null;
  justification: string | null;
  replacementEmployeeName: string | null;
  internalNotes: string | null;
}

export interface Requisition extends RequisitionFields {
  id: string;
  requisitionNumber: string;
  status: RequisitionStatus;
  headcountFilled: number;
  budgetReserved: number;
  hiringManagerName: string;
  recruiterName: string | null;
  rejectionReason: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  department: Department;
  location: Location;
  jobGrade: JobGrade;
}

export interface Approval {
  id: string;
  round: number;
  approvalLevel: number;
  approverRole: ApproverRole;
  approverUserId: string;
  approverName: string;
  status: string;
  decision: Decision | null;
  comments: string | null;
  dueDate: string | null;
  respondedAt: string | null;
  slaStatus: 'ON_TRACK' | 'WARNING' | 'OVERDUE';
  ruleCondition: string | null;
}

export interface RequisitionDetail extends Requisition {
  costCenter: CostCenter;
  job: { id: string; title: string; status: JobStatus } | null;
  approvals: Approval[];
  approvalHistory: Approval[];
  canManage: boolean;
  canDecide: boolean;
  actions: RequisitionAction[];
}

export interface RequisitionStats {
  total: number;
  byStatus: Record<RequisitionStatus, number>;
  pendingApproval: number;
  overdueApprovals: number;
  awaitingMe: number;
  activeHiring: number;
  openPositions: number;
  filledThisMonth: number;
  avgDaysToFill: number | null;
}

export interface QueueItem { requisition: Requisition; approval: Approval; slaStatus: Approval['slaStatus'] }

export interface BudgetCenter {
  id: string; code: string; name: string; currency: string; fiscalYear: number;
  total: number; used: number; reserved: number; available: number; utilization: number;
  requisitions: { id: string; requisitionNumber: string; jobTitle: string; status: RequisitionStatus; headcount: number; headcountFilled: number; reserved: number }[];
}

export interface AuditEntry {
  id: string; action: string; actionDescription?: string; description?: string; changedByName?: string;
  userEmail?: string; entityType?: string; createdAt: string; metadata?: { changes?: string[] };
}

// ---- Forms -------------------------------------------------------------------------

export type FieldType =
  | 'text' | 'email' | 'phone' | 'textarea' | 'select' | 'multiselect'
  | 'date' | 'file' | 'checkbox' | 'radio' | 'number';

export interface FormField {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  order: number;
}

export interface FormSettings {
  requireLogin?: boolean;
  collectResume?: boolean;
  collectCoverLetter?: boolean;
  autoSendConfirmationEmail?: boolean;
}

export interface ApplicationForm {
  id: string;
  title: string;
  description: string | null;
  slug: string;
  jobId: string | null;
  fields: FormField[];
  settings: FormSettings;
  isActive: boolean;
  isTemplate: boolean;
  isDefault: boolean;
  submissionCount: number;
  welcomeMessage: string | null;
  thankYouMessage: string | null;
  createdAt: string;
}

export interface PublicForm extends Omit<ApplicationForm, 'isActive' | 'isTemplate' | 'isDefault' | 'submissionCount' | 'createdAt' | 'jobId'> {
  tenantId: string;
  acceptingApplications: boolean;
  job: Job | null;
}

export interface Submission { id: string; data: Record<string, unknown>; coverLetter: string | null; status: string; createdAt: string }

// ---- Campaigns, analytics, search -----------------------------------------------------

export interface Criteria {
  skills?: string[];
  location?: string;
  applicationStatus?: ApplicationStatus[];
  jobIds?: string[];
  candidateIds?: string[];
}
export type CampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'paused' | 'cancelled';
export interface CampaignFields { name: string; subject: string; textContent: string; recipientCriteria?: Criteria }
export interface Campaign extends CampaignFields {
  id: string; status: CampaignStatus; scheduledAt: string | null; sentAt: string | null;
  totalRecipients: number; sentCount: number; failedCount: number; createdAt: string;
}
export interface Recipient { id: string; email: string; firstName: string; lastName: string; status: 'pending' | 'sending' | 'sent' | 'failed'; error: string | null }

export interface Dashboard {
  totalJobs: number; activeJobs: number; totalCandidates: number; newCandidates: number;
  totalApplications: number; newApplications: number; upcomingInterviews: number; openOffers: number;
  stages: { status: ApplicationStatus; count: number }[];
}

export interface Report {
  from: string;
  days: number;
  funnel: { stage: Stage; count: number; conversion: number | null }[];
  closed: { rejected: number; withdrawn: number };
  trend: { date: string; count: number }[];
  sources: { source: string; applications: number; interviewed: number; offered: number; hired: number; share: number }[];
  jobs: { jobId: string; title: string; status: JobStatus; applications: number; interviewed: number; offered: number; hired: number }[];
  timeToHire: { hires: number; averageDays: number | null; medianDays: number | null };
  offers: { sent: number; accepted: number; declined: number; waiting: number; acceptanceRate: number | null };
  interviews: { total: number; planned: number; completed: number; cancelled: number; averageRating: number | null };
  topSkills: { skill: string; count: number }[];
  requisitionAging: { range: string; count: number }[];
}

export interface SearchResults {
  candidates: Pick<Candidate, 'id' | 'firstName' | 'lastName' | 'email'>[];
  jobs: Pick<Job, 'id' | 'title' | 'status' | 'location'>[];
  requisitions: Pick<Requisition, 'id' | 'requisitionNumber' | 'jobTitle' | 'status'>[];
}

export interface CandidateMatches {
  mode: 'semantic' | 'keyword';
  terms: string[];
  results: { score: number; matched: string[]; candidate: Pick<Candidate, 'id' | 'firstName' | 'lastName' | 'email' | 'location' | 'skills'> }[];
}

export interface Fit { method: 'ai' | 'skills'; matchScore: number; strengths: string[]; gaps: string[]; recommendation: string }

export interface Connection {
  provider: 'googleCalendar' | 'zoom' | 'email' | 'ai';
  name: string;
  managedBy: 'company' | 'server';
  connected: boolean;
  ready?: boolean;
  account?: string | null;
  /** Emails that could not be sent yet. */
  waiting?: { count: number; error?: string };
}
export interface ConnectionSettings {
  zoom?: { accountId?: string; clientId?: string; clientSecret?: string };
  googleCalendar?: { clientId?: string; clientSecret?: string };
}

// ---- Candidate portal -----------------------------------------------------------------

export interface CandidateAccount {
  id: string; email: string; firstName: string; lastName: string; phone: string | null; location: string | null;
  headline: string | null; bio: string | null; skills: string[] | null; linkedinUrl: string | null;
  githubUrl: string | null; portfolioUrl: string | null; resumeUrl: string | null; yearsOfExperience: string | null;
  currentCompany: string | null; currentTitle: string | null; tenantId: string;
}
export interface MyApplication {
  id: string; status: ApplicationStatus; appliedAt: string; updatedAt: string; offer: Offer | null;
  job: Pick<Job, 'id' | 'title' | 'company' | 'location' | 'employmentType' | 'workModel' | 'status'>;
}
export interface MyInterview {
  id: string; applicationId: string; jobTitle: string; type: InterviewType; status: InterviewStatus; scheduledAt: string;
  timezone: string | null; durationMinutes: number; meetingLink: string | null; location: string | null; interviewerName: string | null;
}
export interface RecommendedJob { job: Job; matchScore: number; matchedSkills: string[]; missingSkills: string[]; recommendation: string }

/** What became of one file from a folder. */
export interface FromFolder { candidate: { id: string; firstName: string; lastName: string; email: string }; isNew: boolean; onJob: boolean }
