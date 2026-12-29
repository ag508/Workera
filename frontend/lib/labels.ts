import type * as T from './api/types';

/** Every word shown for a stored value lives here, so screens cannot disagree. */
export const STAGES: T.Stage[] = ['applied', 'screening', 'shortlisted', 'interview', 'offer', 'hired'];

export const APPLICATION_LABEL: Record<T.ApplicationStatus, string> = {
  applied: 'Applied',
  screening: 'Screening',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** What a candidate reads. Internal steps such as "Shortlisted" stay internal. */
export const CANDIDATE_LABEL: Record<T.ApplicationStatus, string> = {
  applied: 'Received',
  screening: 'In review',
  shortlisted: 'In review',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

export type Tone = 'neutral' | 'good' | 'active' | 'warning' | 'bad';

export const JOB: Record<T.JobStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  posted: { label: 'Open', tone: 'active' },
  closed: { label: 'Closed', tone: 'neutral' },
};

export const REQUISITION: Record<T.RequisitionStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'warning' },
  PENDING_APPROVAL: { label: 'Waiting for approval', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'good' },
  REJECTED: { label: 'Rejected', tone: 'bad' },
  POSTED: { label: 'Posted', tone: 'active' },
  ACTIVE_HIRING: { label: 'Hiring', tone: 'active' },
  FILLED: { label: 'Filled', tone: 'good' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  ON_HOLD: { label: 'On hold', tone: 'warning' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

export const INTERVIEW: Record<T.InterviewStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'active' },
  confirmed: { label: 'Confirmed', tone: 'good' },
  rescheduled: { label: 'Rescheduled', tone: 'active' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
};

export const CAMPAIGN: Record<T.CampaignStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  scheduled: { label: 'Scheduled', tone: 'active' },
  sending: { label: 'Sending', tone: 'active' },
  sent: { label: 'Sent', tone: 'good' },
  paused: { label: 'Paused', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const INTERVIEW_TYPE: Record<T.InterviewType, string> = {
  phone: 'Phone call',
  video: 'Video call',
  'in-person': 'In person',
  technical: 'Technical interview',
  hr: 'HR interview',
  final: 'Final interview',
};

export const EMPLOYMENT: Record<T.EmploymentType, string> = {
  full_time: 'Full time',
  part_time: 'Part time',
  contract: 'Contract',
  intern: 'Internship',
  temporary: 'Temporary',
};

export const WORK_MODEL: Record<string, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On site' };

export const ROLE: Record<T.Role, { label: string; can: string }> = {
  admin: { label: 'Admin', can: 'Everything, including team and settings' },
  recruiter: { label: 'Recruiter', can: 'Jobs, candidates, interviews and campaigns' },
  hiring_manager: { label: 'Hiring manager', can: 'The same as a recruiter, and requests headcount' },
  viewer: { label: 'Viewer', can: 'Reads, gives interview feedback, decides approvals' },
};

export const APPROVER: Record<T.ApproverRole, string> = {
  HRBP: 'HR partner',
  FINANCE: 'Finance',
  DEPT_HEAD: 'Department head',
  EXECUTIVE: 'Executive',
};

const SOURCES: Record<string, string> = {
  careers: 'Careers page',
  portal: 'Candidate portal',
  recruiter: 'Added by the team',
  linkedin: 'LinkedIn',
  google: 'Google',
  indeed: 'Indeed',
  naukri: 'Naukri',
  foundit: 'foundit',
  ziprecruiter: 'ZipRecruiter',
  talent: 'Talent.com',
  telegram: 'Telegram',
  email: 'Email',
  feed: 'Job feed',
  unknown: 'Not recorded',
};
/** The places people are asked about most, for the filter. */
export const SOURCE_CHOICES = ['careers', 'portal', 'recruiter', 'linkedin', 'indeed', 'naukri', 'foundit', 'shine', 'google', 'telegram', 'adzuna', 'jooble', 'talent', 'careerjet', 'ziprecruiter', 'email', 'referral'];
export const sourceLabel = (source: string) =>
  SOURCES[source] || source.charAt(0).toUpperCase() + source.slice(1).replace(/[_-]/g, ' ');
