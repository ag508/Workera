import { download, full, request, type Upload } from './client';
import type * as T from './types';

const as = 'candidate' as const;
const base = '/integrations/candidate';
const get = <R>(path: string, query?: object) => request<R>(base + path, { as, query });
const post = <R = void>(path: string, body?: unknown) => request<R>(base + path, { as, method: 'POST', body: body ?? {} });

interface Signed { accessToken: string; candidate: T.CandidateAccount }

/** What needs no account: careers pages and application forms. Also called on the server. */
export const site = {
  company: (slug: string) => request<T.Company>(`${base}/company/${encodeURIComponent(slug)}`),
  jobs: (tenantId: string, query: { keywords?: string; location?: string } = {}) =>
    request<{ jobs: T.Job[]; total: number }>(`${base}/jobs`, { query: { tenantId, limit: 100, ...query } }),
  job: (id: string) => request<T.PublicJob>(`${base}/jobs/${id}`),
  sitemap: () => request<{ company: string; id: string; changed: string }[]>('/job-boards/sitemap'),
  jobForm: (jobId: string) => request<T.PublicForm>(`${base}/jobs/${jobId}/form`),
  form: (slug: string) => request<T.PublicForm>(`/integrations/forms/slug/${encodeURIComponent(slug)}`),
  submit: (body: { slug: string; data: object; coverLetter?: string; resume?: Upload; source?: string }) =>
    // A signed-in candidate applies as themselves.
    request<{ message: string }>('/integrations/forms/submit', { method: 'POST', body, as }),
  readResume: (resume: Upload) => request<ParsedResume>(`${base}/resume/parse`, { method: 'POST', body: { resume } }),
  unsubscribe: (token: string) => request('/campaigns/unsubscribe', { method: 'POST', body: { token } }),
};

export interface ParsedResume {
  personalInfo?: { firstName?: string; lastName?: string; email?: string; phone?: string; location?: string; linkedinUrl?: string };
  totalYearsOfExperience?: number;
  /** Without text in the file, nothing could be filled in. */
  readable: boolean;
}

/** Everything a signed-in candidate can do. */
export const portal = {
  account: {
    login: (body: { email: string; password: string; tenantId: string }) =>
      request<Signed>(`${base}/login`, { method: 'POST', body }),
    sendCode: (body: { email: string; firstName: string; tenantId: string }) =>
      request(`${base}/otp/request-register`, { method: 'POST', body }),
    register: (body: object) => request<Signed>(`${base}/otp/verify-register`, { method: 'POST', body }),
    sendReset: (body: { email: string; tenantId: string }) => request(`${base}/password-reset/request`, { method: 'POST', body }),
    reset: (token: string, newPassword: string) => request(`${base}/password-reset/confirm`, { method: 'POST', body: { token, newPassword } }),
    me: () => get<T.CandidateAccount>('/profile'),
    update: (body: object) => request<T.CandidateAccount>(`${base}/profile`, { as, method: 'PATCH', body }),
    changePassword: (body: object) => post('/change-password', body),
    importResume: (resume: Upload) => post<ParsedResume>('/resume/import', { resume }),
    resume: (resumeUrl: string) => download(base + resumeUrl, as, 'resume'),
    exportData: () => request<object>('/gdpr/me/export', { as }),
    erase: () => request('/gdpr/me', { as, method: 'DELETE' }),
  },
  applications: {
    list: () => get<T.MyApplication[]>('/applications'),
    withdraw: (id: string) => post(`/applications/${id}/withdraw`),
    answerOffer: (id: string, accept: boolean) => post(`/applications/${id}/offer-response`, { accept }),
  },
  interviews: () => get<T.MyInterview[]>('/interviews'),
  messages: {
    list: () => full<{ data: T.Message[]; unread: number }>(`${base}/messages`, { as }),
    reply: (id: string, content: string) => post(`/messages/${id}/reply`, { content }),
    markRead: (id: string) => request(`${base}/messages/${id}/read`, { as, method: 'PUT', body: {} }),
  },
  recommended: () => get<T.RecommendedJob[]>('/jobs/recommended', { limit: 10 }),
  saved: {
    list: () => get<{ savedJobs: T.Job[] }>('/saved-jobs'),
    add: (jobId: string) => post('/saved-jobs', { jobId }),
    remove: (jobId: string) => request(`${base}/saved-jobs/${jobId}`, { as, method: 'DELETE' }),
  },
};
