import { expect, test } from '@playwright/test';
import { api, company, toast, unique, watch } from './helpers';

const shots = process.env.SHOTS;

test('job boards: connect, publish to them, collect and sort applications', async ({ page }) => {
  const healthy = watch(page);
  const { token, slug } = await company(page);
  const dialog = page.getByRole('dialog');

  await page.goto('/dashboard/settings?tab=boards');
  await page.getByRole('button', { name: 'Switch on Talent.com' }).click();
  await toast(page, 'Switched on');
  await page.getByRole('button', { name: 'Switch on Google for Jobs' }).click();
  await expect(page.getByRole('button', { name: 'Switch off Google for Jobs' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch on Naukri' }).click();
  await expect(page.getByRole('button', { name: 'Switch off Naukri' })).toBeVisible();
  await page.getByLabel('Country').selectOption('IN');
  await toast(page, 'Country saved');
  if (shots) await page.screenshot({ path: `${shots}/boards-settings.png`, fullPage: true });

  const title = 'Platform Engineer';
  const job = await api('/jobs', token, { title, description: 'Run the platform.', location: 'Pune', skills: ['PostgreSQL'] });
  await page.goto(`/dashboard/jobs/${job.id}`);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(dialog.getByLabel('Talent.com')).toBeChecked();
  if (shots) await page.screenshot({ path: `${shots}/boards-publish.png` });
  await dialog.getByRole('button', { name: 'Publish' }).click();
  await toast(page, 'Published');

  await page.getByRole('tab', { name: 'Promote' }).click();
  await expect(page.getByText('In the feed')).toBeVisible();
  await expect(page.getByText('Google can find it')).toBeVisible();

  await page.getByRole('button', { name: 'Take down from Talent.com' }).click();
  await expect(page.getByText('Taken down')).toBeVisible();
  await page.getByRole('button', { name: 'Post on Talent.com' }).click();
  await expect(page.getByText('In the feed')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/boards-job.png`, fullPage: true });

  // What the board does: read the address from the feed and deliver applications to it.
  const xml = await (await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/integrations/jobs/feed/${slug}/talent`)).text();
  expect(xml).toContain('<country><![CDATA[IN]]></country>');
  const address = new URL(xml.match(/talent-apply-posturl><!\[CDATA\[(.+?)\]\]/)![1]).pathname;
  const deliver = (name: string, jobId?: string) => {
    const email = `${name.split(' ')[0].toLowerCase()}-${unique()}@example.com`;
    const text = `${name}\n${email}\n\nSkills: PostgreSQL\n\nExperience\nEngineer, 2019 to 2026`;
    return api(address, undefined, { id: unique(), job: { jobId }, applicant: { fullName: name, email, resume: { file: { fileName: 'resume.txt', data: Buffer.from(text).toString('base64') } } } });
  };
  await deliver('Tara Talent', job.id);
  await deliver('Uma Unclear');

  await page.goto(`/dashboard/jobs/${job.id}`);
  await expect(page.getByRole('link', { name: 'Tara Talent' })).toBeVisible();
  await page.getByLabel('Came from').selectOption('naukri');
  await expect(page.getByRole('link', { name: 'Tara Talent' })).toBeHidden();
  await page.getByLabel('Came from').selectOption('talent');
  await page.getByLabel('Order').selectOption('match');
  await expect(page.getByRole('link', { name: 'Tara Talent' })).toBeVisible();

  await page.getByRole('button', { name: 'Look through them' }).click();
  if (shots) await page.screenshot({ path: `${shots}/boards-waiting.png` });
  await dialog.getByRole('button', { name: 'Add to a job' }).click();
  await dialog.getByLabel('Job', { exact: true }).selectOption({ label: title });
  await dialog.getByRole('button', { name: 'Add application' }).click();
  await toast(page, 'Application added');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Uma Unclear' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/boards-applicants.png` });
  healthy();
});
