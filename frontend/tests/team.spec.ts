import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { api, company, invitationFor, PASSWORD, RESUME, toast, unique, visitor, watch } from './helpers';

test('jobs: write, publish, adapt the form, copy, close and delete', async ({ page, browser }) => {
  const healthy = watch(page);
  const { slug } = await company(page);
  await page.goto('/dashboard/jobs/new');
  await page.getByLabel('Job title').fill('Data Analyst');
  await page.getByLabel('Location').fill('Lisbon');
  await page.getByLabel('Salary from').fill('50000');
  await page.getByLabel('Skills').fill('SQL, Python');
  await page.getByRole('button', { name: /Fill in a template|Write a draft/ }).click();
  await expect(page.getByLabel('Description')).toHaveValue(/Data Analyst/);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('heading', { name: 'Data Analyst', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).click();
  await toast(page, 'Published');

  await page.getByRole('tab', { name: 'Application form' }).click();
  await page.getByRole('button', { name: 'Add a question' }).click();
  await page.getByLabel('Question').last().fill('Which tools do you use?');
  await page.getByLabel('Answer', { exact: true }).last().selectOption('multiselect');
  await page.getByLabel('Choices').last().fill('Tableau\nLooker');
  await page.getByLabel('An answer is required').last().check();
  await page.getByRole('button', { name: 'Save form' }).click();
  await toast(page, 'Application form saved');

  const guest = await visitor(browser);
  await guest.goto(`/careers/${slug}`);
  await guest.getByRole('link', { name: /Data Analyst/ }).click();
  await guest.getByRole('link', { name: 'Apply for this job' }).first().click();
  await guest.getByLabel('First name').fill('Gus');
  await guest.getByLabel('Last name').fill('Guest');
  await guest.getByLabel('Email').fill(`gus-${unique()}@example.com`);
  await guest.getByLabel('Years of experience').fill('3');
  await guest.getByLabel(/authorized to work/).selectOption({ index: 1 });
  await guest.getByRole('button', { name: 'Send application' }).click();
  await expect(guest.getByRole('alert').filter({ hasText: 'Which tools do you use?' })).toBeVisible();
  await guest.getByLabel('Looker').check();
  await guest.getByRole('button', { name: 'Send application' }).click();
  await expect(guest.getByText('Your application has arrived')).toBeVisible();

  await page.getByRole('tab', { name: 'Applicants' }).click();
  await page.getByRole('link', { name: 'Gus Guest' }).click();
  await expect(page.getByText('Looker')).toBeVisible();
  await page.getByLabel('Notes').fill('Knows Looker');
  await page.getByRole('button', { name: 'Save notes' }).click();
  await toast(page, 'Notes saved');
  await page.getByRole('link', { name: 'Data Analyst' }).click();
  await page.getByRole('tab', { name: 'Best fit' }).click();
  await page.getByRole('button', { name: 'Rank applicants' }).click();
  await expect(page.getByText(/Gus Guest|No applicant meets/)).toBeVisible();

  await page.getByRole('tab', { name: 'Description' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Location').fill('Porto');
  await page.getByRole('button', { name: 'Save job' }).click();
  await expect(page.getByText('Porto')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close job' }).click();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete job' }).click();
  await expect(page).toHaveURL(/\/dashboard\/jobs$/);
  healthy();
});

test('candidates: from a resume, from a list, tags, export, search and removal', async ({ page }) => {
  const healthy = watch(page);
  await company(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/dashboard/candidates');
  await page.getByRole('button', { name: 'Add candidate' }).click();
  await dialog.getByLabel('From a resume').setInputFiles(RESUME);
  await dialog.getByRole('button', { name: 'Read resume' }).click();
  await expect(page.getByRole('heading', { name: 'Cora Candidate' })).toBeVisible();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  expect(readFileSync(await (await file).path(), 'utf8')).toContain('Cora Candidate');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dialog.getByLabel('Location').fill('Hamburg');
  await dialog.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Hamburg').first()).toBeVisible();

  await page.goto('/dashboard/candidates');
  // Many at once: a new person, the same one again, and a file that is none of these.
  await page.getByRole('button', { name: 'Add many resumes' }).click();
  const many = page.getByRole('dialog');
  const nora = `Nora Folder\nnora-${unique()}@example.com\n\nSkills\nWelding, Rust`;
  const text = (name: string, content: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
  await many.getByLabel('Resume files').setInputFiles([text('a.txt', nora), text('b.txt', nora), text('c.txt', 'nothing to see here'), text('photo.gif', 'x')]);
  await expect(many.getByText('1 file left out')).toBeVisible();
  await many.getByRole('button', { name: 'Add 3 resumes' }).click();
  await expect(many.getByText('3 of 3 resumes read, 1 with a problem')).toBeVisible();
  await expect(many.getByText('Added', { exact: true })).toHaveCount(1);
  await expect(many.getByText('Already there')).toHaveCount(1);
  await expect(many.getByText('Not added')).toHaveCount(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/many.png` });
  await many.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('link', { name: 'Nora Folder' })).toBeVisible();

  await page.getByRole('button', { name: 'Import a list' }).click();
  await dialog.getByLabel('CSV file').setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('First Name,Last Name,Email,Skills\r\nIda,"Ito, PhD",ida@example.com,Go; Rust\r\nCora,Again,cora@example.com,\r\n') });
  await dialog.getByRole('button', { name: 'Import' }).click();
  await expect(dialog.getByText('1 candidate added. 1 left out')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Select Ida Ito, PhD').check();
  await page.getByRole('button', { name: 'With selected' }).click();
  await page.getByRole('menuitem', { name: 'Add tags' }).click();
  await dialog.getByLabel('Tags').fill('silver medalist');
  await dialog.getByRole('button', { name: 'Add tags' }).click();
  await expect(page.getByText('silver medalist')).toBeVisible();
  await page.getByLabel('Select Ida Ito, PhD').check();
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'With selected' }).click();
  await page.getByRole('menuitem', { name: 'Export as CSV' }).click();
  expect(readFileSync(await (await csv).path(), 'utf8')).toContain('"Ito, PhD"');

  await page.getByRole('tab', { name: 'Search by need' }).click();
  await page.getByLabel('Who are you looking for?').fill('Rust engineer');
  await page.getByRole('button', { name: 'Find people' }).click();
  await expect(page.getByRole('link', { name: 'Ida Ito, PhD' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cora Candidate' })).toBeHidden();
  await page.getByLabel('Search people, jobs and requisitions').fill('Cora');
  await page.getByRole('link', { name: /Cora Candidate/ }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Delete for good' }).click();
  await expect(page).toHaveURL(/\/dashboard\/candidates$/);
  await expect(page.getByRole('link', { name: 'Ida Ito, PhD' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cora Candidate' })).toBeHidden();
  healthy();
});

test('campaigns: choose people, save, change, schedule and cancel', async ({ page }) => {
  const { token } = await company(page);
  await api('/candidates/bulk/import', token, { candidates: [{ email: `a-${unique()}@example.com`, firstName: 'Gia', lastName: 'Go', skills: ['Go'] }, { email: `b-${unique()}@example.com`, firstName: 'Rex', lastName: 'Rust', skills: ['Rust'] }] });
  await page.goto('/dashboard/campaigns/new');
  await expect(page.getByText('2 people')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Go people');
  await page.getByLabel('Skills').fill('Go');
  await expect(page.getByText(/1 person, such as Gia Go/)).toBeVisible();
  await page.getByLabel('Subject').fill('A job for you');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('heading', { name: 'Go people' })).toBeVisible();
  await page.getByLabel('Subject').fill('A new job for you');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await toast(page, 'Campaign saved');
  await page.getByRole('button', { name: 'Schedule' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Schedule' }).click();
  // Without an email provider the server refuses, and says so where the person is looking.
  await expect(page.getByText(/Goes out/).or(page.getByRole('dialog').getByRole('alert'))).toBeVisible();
});

test('settings: careers page, profile, password, audit and roles', async ({ page, browser }) => {
  const healthy = watch(page);
  const { slug, email, token } = await company(page);
  await page.goto('/dashboard/settings?tab=company');
  await page.getByLabel(/Headline/).fill('Build things that last');
  await page.getByRole('button', { name: 'Save' }).click();
  await toast(page, 'Careers page updated');
  const guest = await visitor(browser);
  await guest.goto(`/careers/${slug}`);
  await expect(guest.getByRole('heading', { name: 'Build things that last' })).toBeVisible();

  await page.getByRole('tab', { name: 'Your profile' }).click();
  await page.getByLabel(/Job title/).fill('Head of People');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await toast(page, 'Profile saved');
  await page.getByLabel('Current password').fill('wrong-password');
  await page.getByLabel('New password').fill('another-horse-9');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /password/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Change password' }).click();
  await toast(page, 'Password changed');

  await page.getByRole('tab', { name: 'Organization' }).click();
  await page.getByRole('button', { name: 'Add approval rule' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Large teams');
  await dialog.getByLabel('Code').fill('BIG');
  await dialog.getByLabel('Who approves').selectOption('EXECUTIVE');
  await dialog.getByLabel('Applies when').selectOption('HEADCOUNT');
  await dialog.getByLabel('Is', { exact: true }).selectOption('gte');
  await dialog.getByLabel('People').fill('9');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Executive, when people to hire are at least 9')).toBeVisible();
  await page.getByRole('tab', { name: 'Privacy and audit' }).click();
  await expect(page.getByText('Added approval rule')).toBeVisible();

  // Someone who may only read gets no buttons that would be refused.
  const viewer = `vic-${unique()}@example.com`;
  await api('/users/invite', token, { email: viewer, firstName: 'Vic', lastName: 'Viewer', role: 'viewer' });
  const link = new URLSearchParams((await invitationFor(viewer)).split('#')[1]);
  await api('/users/invitation/accept', undefined, { email: viewer, token: link.get('token'), password: PASSWORD });
  await guest.goto('/dashboard/settings?tab=team');
  await guest.getByLabel('Work email').fill(viewer);
  await guest.getByLabel('Password').fill(PASSWORD);
  await guest.getByRole('button', { name: 'Sign in' }).click();
  await expect(guest.getByText(email)).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Invite someone' })).toBeHidden();
  await expect(guest.getByRole('button', { name: 'New', exact: true })).toBeHidden();
  await expect(guest.getByRole('tab', { name: 'Privacy and audit' })).toBeHidden();
  await guest.getByRole('button', { name: 'Your account' }).click();
  await guest.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(guest.getByRole('heading', { name: 'Sign in to your hiring team' })).toBeVisible();
  healthy();
});
