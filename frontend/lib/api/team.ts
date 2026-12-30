import { download, full, request, type Upload } from './client';
import type * as T from './types';

const as = 'team' as const;
const get = <R>(path: string, query?: object) => request<R>(path, { as, query });
const post = <R = void>(path: string, body?: unknown) => request<R>(path, { as, method: 'POST', body: body ?? {} });
const put = <R = void>(path: string, body?: unknown) => request<R>(path, { as, method: 'PUT', body: body ?? {} });
const patch = <R = void>(path: string, body?: unknown) => request<R>(path, { as, method: 'PATCH', body });
const del = <R = void>(path: string) => request<R>(path, { as, method: 'DELETE' });

export interface Signed { accessToken: string; user: T.User }
interface Paged<R> { data: R[]; total: number; page: number; limit: number }

/** Everything a signed-in teammate can do. */
export const team = {
  account: {
    login: (email: string, password: string) => request<Signed>('/users/login', { method: 'POST', body: { email, password } }),
    sendCode: (body: { email: string; firstName: string }) => request('/users/otp/request-register', { method: 'POST', body }),
    register: (body: object) => request<Signed>('/users/otp/verify-register', { method: 'POST', body }),
    sendResetCode: (email: string) => request('/users/otp/request-password-reset', { method: 'POST', body: { email } }),
    acceptInvitation: (body: { email: string; token: string; password: string }) =>
      request<Signed>('/users/invitation/accept', { method: 'POST', body }),
    resetPassword: (body: { email: string; otpCode: string; newPassword: string }) =>
      request('/users/otp/reset-password', { method: 'POST', body }),
    me: () => get<T.User>('/users/me'),
    update: (body: Partial<T.User>) => patch<T.User>('/users/me', body),
    changePassword: (body: object) => post('/users/me/change-password', body),
    finishOnboarding: () => post('/users/onboarding/complete'),
  },
  company: {
    get: () => get<T.Company>('/company'),
    update: (body: object) => put<T.Company>('/company', body),
  },
  users: {
    list: () => get<T.User[]>('/users'),
    invite: (body: object) => post<T.User>('/users/invite', body),
    update: (id: string, body: Partial<Pick<T.User, 'role' | 'approvalRoles' | 'isActive'>>) => patch(`/users/${id}`, body),
  },
  analytics: {
    dashboard: () => get<T.Dashboard>('/analytics/dashboard'),
    report: (days: number, jobId?: string) => get<T.Report>('/analytics/report', { days, jobId }),
  },
  activity: (query: { entityId?: string; limit?: number }) =>
    full<{ activities: T.Activity[]; total: number }>('/activity-feed', { as, query }),
  search: {
    everything: (q: string) => get<T.SearchResults>('/search', { q }),
    candidates: (query: string, limit = 50) => post<T.CandidateMatches>('/search/candidates', { query, limit }),
  },
  ai: {
    status: () => get<{ enabled: boolean }>('/ai/status'),
    describeJob: (body: object) => post<{ jobDescription: string; source: 'ai' | 'template' }>('/ai/generate-jd', body),
  },
  jobs: {
    list: () => get<T.Job[]>('/jobs'),
    get: (id: string) => get<T.Job>(`/jobs/${id}`),
    create: (body: T.JobFields) => post<T.Job>('/jobs', body),
    update: (id: string, body: Partial<T.JobFields>) => put<T.Job>(`/jobs/${id}`, body),
    publish: (id: string, channels?: string[]) => put<T.Job>(`/jobs/${id}/post`, { channels }),
    close: (id: string) => put<T.Job>(`/jobs/${id}/close`),
    duplicate: (id: string) => post<T.Job>(`/jobs/${id}/duplicate`),
    remove: (id: string) => del(`/jobs/${id}`),
  },
  boards: {
    list: () => get<T.JobBoardOverview>('/job-boards'),
    set: (id: string, body: object) => put<T.JobBoardOverview>(`/job-boards/${id}`, body),
    setCountry: (country: string) => put<T.JobBoardOverview>('/job-boards/country', { country }),
    forJob: (jobId: string) => get<T.JobOnBoard[]>(`/job-boards/jobs/${jobId}`),
    choose: (jobId: string, channels: string[]) => put<T.JobOnBoard[]>(`/job-boards/jobs/${jobId}`, { channels }),
    retry: (jobId: string) => post<T.JobOnBoard[]>(`/job-boards/jobs/${jobId}/retry`),
    mailbox: () => get<T.Mailbox | null>('/job-boards/mailbox'),
    connectMailbox: (body: { host: string; user: string; password: string }) => put<T.Mailbox>('/job-boards/mailbox', body),
    checkMailbox: () => post<T.Mailbox | null>('/job-boards/mailbox/check'),
    disconnectMailbox: () => del('/job-boards/mailbox'),
    waiting: () => get<T.WaitingApplication[]>('/job-boards/inbound'),
    assign: (id: string, body: object) => post<{ applicationId: string }>(`/job-boards/inbound/${id}/assign`, body),
    dismiss: (id: string) => del(`/job-boards/inbound/${id}`),
  },
  applications: {
    list: (query: { jobId?: string; candidateId?: string; status?: string; source?: string; sort?: string; search?: string; page?: number; limit?: number }) =>
      full<Paged<T.Application>>('/applications', { as, query }),
    get: (id: string) => get<T.ApplicationDetail>(`/applications/${id}`),
    add: (candidateId: string, jobId: string) => post<T.Application>('/applications', { candidateId, jobId }),
    move: (id: string, status: T.ApplicationStatus) => put(`/applications/${id}/status`, { status }),
    moveMany: (applicationIds: string[], status: T.ApplicationStatus) =>
      put('/applications/bulk/status', { applicationIds, status }),
    note: (id: string, notes: string) => put(`/applications/${id}/notes`, { notes }),
    offer: (id: string, body: object) => post(`/applications/${id}/offer`, body),
  },
  candidates: {
    search: (body: { searchTerm?: string; page?: number; limit?: number }) =>
      full<{ data: T.Candidate[]; pagination: { total: number; page: number; totalPages: number } }>('/candidates/search', { as, method: 'POST', body }),
    get: (id: string) => get<T.Candidate>(`/candidates/${id}`),
    create: (body: object) => post<T.Candidate>('/candidates', body),
    fromResume: (resume: Upload) => post<T.Candidate>('/candidates/from-resume', { resume }),
    fromFolder: (resume: Upload, jobId?: string) => post<T.FromFolder>('/candidates/from-resume/many', { resume, jobId }),
    update: (id: string, body: object) => put<T.Candidate>(`/candidates/${id}`, body),
    addResume: (id: string, resume: Upload) => post(`/candidates/${id}/resume`, { resume }),
    analyze: (id: string, jobId: string) => post<T.Fit>(`/candidates/${id}/analyze`, { jobId }),
    importMany: (candidates: object[]) => post<{ imported: number; failed: number; errors: string[] }>('/candidates/bulk/import', { candidates }),
    tag: (candidateIds: string[], tags: string[]) => post('/candidates/bulk/tag', { candidateIds, tags }),
    email: (candidateIds: string[], subject: string, message: string) =>
      post<{ sent: number; waiting: number; failed: number }>('/candidates/bulk/email', { candidateIds, subject, message }),
    exportMany: (candidateIds: string[]) => post<Record<string, unknown>[]>('/candidates/bulk/export', { candidateIds }),
    remove: (candidateIds: string[]) => post<{ deleted: number; failed: number }>('/candidates/bulk/delete', { candidateIds }),
    exportData: (id: string) => get<object>(`/gdpr/candidates/${id}/export`),
    erase: (id: string) => del(`/gdpr/candidates/${id}`),
  },
  file: (fileUrl: string, name: string) => download(fileUrl, as, name),
  interviews: {
    list: () => get<T.Interview[]>('/interviews'),
    schedule: (body: object) => full<{ data: T.Interview; warning?: string }>('/interviews', { as, method: 'POST', body }),
    update: (id: string, body: object) => patch(`/interviews/${id}`, body),
    setStatus: (id: string, status: T.InterviewStatus) => put(`/interviews/${id}/status`, { status }),
    reschedule: (id: string, newTime: string) => put(`/interviews/${id}/reschedule`, { newTime }),
    feedback: (id: string, body: T.Feedback) => put(`/interviews/${id}/feedback`, body),
    remind: (id: string) => post(`/interviews/${id}/send-reminder`),
  },
  messages: {
    list: (query: { archived?: boolean; unread?: boolean; starred?: boolean; search?: string }) =>
      full<{ data: T.Message[]; total: number }>('/messages', { as, query: { ...query, limit: 100 } }),
    unread: () => full<{ count: number }>('/messages/unread-count', { as }),
    get: (id: string) => get<T.Message>(`/messages/${id}`),
    send: (body: { to: string; subject: string; content: string; jobTitle?: string }) =>
      post('/messages', { ...body, sendEmailNotification: true }),
    reply: (id: string, content: string) => post(`/messages/${id}/reply`, { content, sendEmailNotification: true }),
    markRead: (id: string) => put(`/messages/${id}/read`),
    star: (id: string) => put(`/messages/${id}/star`),
    archive: (id: string, archived: boolean) => put(`/messages/${id}/${archived ? 'archive' : 'unarchive'}`),
    remove: (id: string) => del(`/messages/${id}`),
  },
  notifications: {
    list: () => full<{ data: T.Notification[]; total: number; unreadCount: number }>('/notifications', { as, query: { limit: 30 } }),
    read: (id: string) => put(`/notifications/${id}/read`),
    readAll: () => put('/notifications/mark-all-read'),
    clearRead: () => del('/notifications/read'),
  },
  requisitions: {
    list: (query: { status?: string; search?: string; page?: number; limit?: number }) =>
      full<{ data: T.Requisition[]; meta: { total: number; page: number; totalPages: number } }>('/requisitions', { as, query }),
    stats: () => get<T.RequisitionStats>('/requisitions/stats'),
    budget: () => get<{ totals: { currency: string; total: number; used: number; reserved: number; available: number }[]; costCenters: T.BudgetCenter[] }>('/requisitions/budget'),
    queue: () => get<T.QueueItem[]>('/requisitions/approvals/queue'),
    get: (id: string) => get<T.RequisitionDetail>(`/requisitions/${id}`),
    audit: (id: string) => get<T.AuditEntry[]>(`/requisitions/${id}/audit`),
    preview: (id: string) => get<Pick<T.Approval, 'approvalLevel' | 'approverRole' | 'approverName' | 'dueDate' | 'ruleCondition'>[]>(`/requisitions/${id}/approval-preview`),
    create: (body: object) => post<T.Requisition>('/requisitions', body),
    update: (id: string, body: object) => put<T.Requisition>(`/requisitions/${id}`, body),
    remove: (id: string) => del(`/requisitions/${id}`),
    decide: (id: string, body: { decision: T.Decision; comments?: string; delegateTo?: string }) => post(`/requisitions/${id}/decision`, body),
    act: (id: string, action: T.RequisitionAction, body?: object) => post(`/requisitions/${id}/${action}`, body),
  },
  organization: {
    list: <R extends T.NamedRecord>(kind: OrganizationKind) => get<R[]>(`/organization/${kind}`),
    create: (kind: OrganizationKind, body: object) => post(`/organization/${kind}`, body),
    update: (kind: OrganizationKind, id: string, body: object) => put(`/organization/${kind}/${id}`, body),
    remove: (kind: OrganizationKind, id: string) => del(`/organization/${kind}/${id}`),
  },
  forms: {
    list: () => get<T.ApplicationForm[]>('/integrations/forms'),
    get: (id: string) => get<T.ApplicationForm>(`/integrations/forms/${id}`),
    template: () => get<T.ApplicationForm>('/integrations/forms/template/default'),
    create: (body: object) => post<T.ApplicationForm>('/integrations/forms', body),
    forJob: (jobId: string) => post<T.ApplicationForm>('/integrations/forms/for-job', { jobId }),
    update: (id: string, body: object) => patch<T.ApplicationForm>(`/integrations/forms/${id}`, body),
    remove: (id: string) => del(`/integrations/forms/${id}`),
    submissions: (id: string) => get<T.Submission[]>(`/integrations/forms/${id}/submissions`),
  },
  campaigns: {
    list: () => get<T.Campaign[]>('/campaigns'),
    get: (id: string) => get<T.Campaign>(`/campaigns/${id}`),
    create: (body: T.CampaignFields) => post<T.Campaign>('/campaigns', body),
    update: (id: string, body: T.CampaignFields) => put<T.Campaign>(`/campaigns/${id}`, body),
    remove: (id: string) => del(`/campaigns/${id}`),
    audience: (criteria: T.Criteria) => post<{ total: number; sample: T.SearchResults['candidates'] }>('/campaigns/audience', criteria),
    recipients: (id: string) => get<T.Recipient[]>(`/campaigns/${id}/recipients`),
    schedule: (id: string, scheduledAt: string) => post(`/campaigns/${id}/schedule`, { scheduledAt }),
    act: (id: string, action: 'send' | 'pause' | 'resume' | 'cancel') => post(`/campaigns/${id}/${action}`),
  },
  connections: {
    status: () => get<T.Connection[]>('/integrations/status'),
    settings: () => get<T.ConnectionSettings>('/integrations/settings'),
    save: (body: T.ConnectionSettings) => post('/integrations/settings', body),
    testZoom: () => post('/integrations/zoom/test'),
    connectGoogle: () => post<{ url: string }>('/integrations/google-calendar/connect'),
    completeGoogle: (code: string, state: string) => post('/integrations/google-calendar/complete', { code, state }),
    disconnect: (provider: 'zoom' | 'googleCalendar') => del(`/integrations/${provider}`),
  },
  audit: (page: number) => full<Paged<T.AuditEntry>>('/audit', { as, query: { page, limit: 50 } }),
  retention: () => get<{ totalCandidates: number; olderThan2Years: number; olderThan5Years: number; candidates: (T.Candidate & { updatedAt: string })[] }>('/gdpr/retention-report'),
};

export type OrganizationKind =
  | 'business-units' | 'departments' | 'locations' | 'cost-centers' | 'job-grades' | 'approval-rules';
