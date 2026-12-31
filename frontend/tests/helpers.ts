import { expect, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read many shapes
type Json = any;
export const PASSWORD = 'correct-horse-9';
export const unique = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** The backend prints one-time codes in development, where no email is sent. */
export const codeFor = (email: string) => fromLog(`Code for ${email} `, /: (\d{6})/);

/** The path of the link in an invitation. */
export const invitationFor = (email: string) => fromLog(`Invitation for ${email}: `, /(\/invitation#[\w=&%.+-]+)/);

async function fromLog(line: string, pattern: RegExp): Promise<string> {
  const log = process.env.WORKEON_LOG;
  if (!log) throw new Error('Set WORKEON_LOG to the file with the output of the development backend');
  let found: string | undefined;
  await expect
    .poll(() => {
      found = readFileSync(log, 'utf8').split('\n').filter((l) => l.includes(line)).at(-1)?.match(pattern)?.[1];
      return found;
    }, { message: `"${line}" in the log` })
    .toBeTruthy();
  return found!;
}

export async function api<R = Json>(path: string, token?: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<R> {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  const json = text ? JSON.parse(text) : undefined;
  return json && typeof json === 'object' && 'data' in json ? json.data : json;
}

/** A company with one admin, ready to use, signed in on the given page. */
export async function company(page: Page) {
  const id = unique();
  const email = `admin-${id}@example.com`;
  await api('/users/otp/request-register', undefined, { email, firstName: 'Ada' });
  const { accessToken: token } = await api('/users/otp/verify-register', undefined, {
    email, firstName: 'Ada', lastName: 'Admin', companyName: `Company ${id}`, password: PASSWORD, otpCode: await codeFor(email),
  });
  await api('/users/onboarding/complete', token, {});
  await page.addInitScript((t) => localStorage.setItem('workeon.team', t), token);
  const { slug, name } = await api('/company', token);
  return { id, email, token, slug, name };
}

/** A person of their own: another browser profile, with nothing signed in. */
export const visitor = async (browser: Browser) => (await browser.newContext()).newPage();

/** Fails the test for errors a person would not see but a developer should. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('response', (r) => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`));
  return () => expect(problems).toEqual([]);
}

export const toast = (page: Page, text: string | RegExp) => expect(page.locator('[data-sonner-toast]').filter({ hasText: text }).first()).toBeVisible();
export const RESUME = {
  name: 'resume.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('Cora Candidate\ncora@example.com\n+1 555 010 2030\nBerlin\n\nSkills: TypeScript, React, Node.js, PostgreSQL\n\nExperience\nSenior Engineer, Example GmbH, 2019 to 2026\nBuilt hiring software with TypeScript, React and PostgreSQL.\n'),
};
