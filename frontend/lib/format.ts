import type * as T from './api/types';

const locale = 'en-US';
const DAY = 86_400_000;

type When = string | Date;
const date = (value: When) =>
  // A plain day such as 2026-03-01 is that day everywhere, not midnight in London.
  typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);

export const formatDay = (value: When) =>
  date(value).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    ...(date(value).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
export const formatWeekday = (value: When) =>
  date(value).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
export const formatTime = (value: When, timeZone?: string) =>
  date(value).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', ...(timeZone && { timeZone, timeZoneName: 'short' }) });
export const formatDateTime = (value: When) => `${formatDay(value)}, ${formatTime(value)}`;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Whole calendar days from today; negative is in the past. */
export const daysFromNow = (value: When) =>
  Math.round((startOfDay(date(value)) - startOfDay(new Date())) / DAY);

/** Whether a moment, or something of that length starting then, is over. */
export const isPast = (value: When, lasting = 0) => date(value).getTime() + lasting * 60_000 < Date.now();
export const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
export function formatAgo(value: When) {
  const minutes = Math.round((date(value).getTime() - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return minutes > -1 && minutes < 1 ? 'just now' : relative.format(minutes, 'minute');
  if (Math.abs(minutes) < 24 * 60 && daysFromNow(value) === 0) return relative.format(Math.round(minutes / 60), 'hour');
  const days = daysFromNow(value);
  return Math.abs(days) < 8 ? relative.format(days, 'day') : formatDay(value);
}

export const formatNumber = (value: number) => value.toLocaleString(locale);
export const formatMoney = (value: number, currency = 'USD') =>
  value.toLocaleString(locale, { style: 'currency', currency, maximumFractionDigits: 0 });

export function formatSalary(job: Pick<T.JobFields, 'salary' | 'salaryMin' | 'salaryMax' | 'currency'>) {
  const currency = job.currency || 'USD';
  if (job.salaryMin && job.salaryMax) return `${formatMoney(job.salaryMin, currency)} to ${formatMoney(job.salaryMax, currency)}`;
  if (job.salaryMin) return `From ${formatMoney(job.salaryMin, currency)}`;
  if (job.salaryMax) return `Up to ${formatMoney(job.salaryMax, currency)}`;
  return job.salary || null;
}

export const fullName = (person?: { firstName?: string | null; lastName?: string | null } | null) =>
  [person?.firstName, person?.lastName].filter(Boolean).join(' ') || 'Unknown';

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** `ACTIVE_HIRING` or `full_time` as words. */
export const words = (value: string) => {
  const text = value.replace(/[_-]+/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const splitList = (value: string | undefined) =>
  (value || '').split(/[,\n]/).map((v) => v.trim()).filter(Boolean);

/** For `<input type="datetime-local">`, in the person's own time zone. */
export const toLocalInput = (value: When) => {
  const d = date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
export const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
