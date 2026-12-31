import { expect, test } from '@playwright/test';
import { api, company, watch } from './helpers';

test('landing page: links lead somewhere, scenes play, examples and questions respond', async ({ page, request }) => {
  const healthy = watch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const links = await page.locator('a[href]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')!))]);
  for (const link of links) {
    const [path, target] = link.split('#');
    if (target) await expect(page.locator(`[id="${target}"]`), link).toHaveCount(1);
    if (path) expect((await request.get(path)).status(), link).toBe(200);
  }

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('heading', { name: 'Follow one hire from start to end' })).toBeInViewport();
  await page.getByRole('heading', { name: 'Send the offer' }).evaluate((h) => h.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.getByText('Your offer from Fernhill').locator('visible=true')).toBeVisible();

  // The stages in the opening explain themselves
  await page.getByRole('button', { name: /^Offer/ }).click();
  await expect(page.getByText('The offer is sent, read and accepted online.')).toBeVisible();

  await page.getByRole('tab', { name: 'Interviews and offers' }).click();
  await expect(page.getByText('Structured feedback', { exact: true })).toBeVisible();
  await expect(page.getByText('Added to Google Calendar')).toBeVisible();
  await page.getByRole('button', { name: 'Stay in control' }).click();
  await expect(page.getByText('Download my data').locator('visible=true')).toBeVisible();

  const results = page.getByRole('list', { name: 'Example results' }).getByRole('listitem');
  await expect(results.first()).toContainText('Leila Haddad');
  await page.getByRole('button', { name: /Backend engineer/ }).click();
  await expect(results.first()).toContainText('Samuel Osei');

  await page.getByText('Do candidates need an account to apply?').click();
  await expect(page.getByText('They open the job, add their resume')).toBeVisible();

  // Every scene that waits for its turn starts once it is scrolled to.
  const waiting = page.locator('[data-play]:visible');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  // Neighbours may start together, so only the end matters.
  await expect(async () => {
    if (await waiting.count()) await waiting.first().evaluate((scene) => scene.scrollIntoView({ block: 'center', behavior: 'instant' }));
    expect(await waiting.count()).toBe(0);
  }).toPass({ intervals: [200] });
  healthy();
});

test.describe('on a phone, without motion', () => {
  test.use({ viewport: { width: 360, height: 740 }, reducedMotion: 'reduce' });

  test('landing page: everything fits and shows at once', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-play]')).toHaveCount(0);
    await expect(page.getByText('Accepted by Jonas').locator('visible=true').first()).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  });
});

test('the contact page is linked from the footer, and the legal pages name the same company', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Contact us' }).click();
  await expect(page.getByRole('heading', { name: 'Contact us', level: 1 })).toBeVisible();
  const main = page.getByRole('main');
  const mail = await main.getByRole('link', { name: /@/ }).getAttribute('href');
  await expect(main.locator('a[href^="tel:"]')).toBeVisible();
  for (const path of ['/privacy', '/terms']) {
    await page.goto(path);
    await expect(main).toContainText(mail!.replace('mailto:', ''));
    await expect(main).not.toContainText(/workera|\.ai\b/i);
  }
});

test('search engines get one address, one name and a picture for each page', async ({ page, request }) => {
  const { token, slug, name } = await company(page);
  const job = await api('/jobs', token, { title: 'Found Once', description: 'Is found once.' });
  await api(`/jobs/${job.id}/post`, token, {}, 'PUT');
  const jobPath = `/careers/${slug}/jobs/${job.id}`;
  for (const [path, own, site] of [['/', '/', 'Workeon'], ['/contact?a=b', '/contact', 'Workeon'], [`${jobPath}?source=naukri`, jobPath, name]]) {
    await page.goto(path);
    const canonical = new URL((await page.locator('link[rel="canonical"]').getAttribute('href'))!);
    expect(canonical.pathname + canonical.search).toBe(own);
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', site);
  }
  await page.goto('/');
  const picture = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!);
  expect((await request.get(picture.pathname)).headers()['content-type']).toBe('image/png');
  const schema = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(schema['@graph'].map((s: { name: string }) => s.name)).toEqual(['Kauzway Technologies Pvt Ltd', 'Workeon', 'Workeon']);
  expect(await (await request.get('/sitemap.xml')).text()).toContain(jobPath);
});

test('the browser tab names the page, and the person or job that is open', async ({ page }) => {
  const { token, slug, name } = await company(page);
  const person = await api('/candidates', token, { firstName: 'Tara', lastName: 'Title', email: 'tara@example.com' });
  const job = await api('/jobs', token, { title: 'Tab Tester', description: 'Reads tabs.' });
  await api(`/jobs/${job.id}/post`, token, {}, 'PUT');
  const titles: [string, string][] = [
    ['/', 'Workeon | Hiring and applicant tracking software'],
    ['/contact', 'Contact us | Workeon'],
    ['/register', 'Create a company account | Workeon'],
    ['/portal/login', 'Candidate sign in | Workeon'],
    ['/nowhere', 'Page not found | Workeon'],
    [`/careers/${slug}`, `Jobs at ${name}`],
    [`/careers/${slug}/jobs/${job.id}`, `Tab Tester at ${name}`],
    [`/careers/${slug}/jobs/${job.id}/apply`, `Apply: Tab Tester at ${name}`],
    ['/dashboard', 'Dashboard | Workeon'],
    ['/dashboard/requisitions/budget', 'Hiring budget | Workeon'],
    [`/dashboard/jobs/${job.id}`, 'Tab Tester | Workeon'],
    [`/dashboard/candidates/${person.id}`, 'Tara Title | Workeon'],
  ];
  for (const [path, title] of titles) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(title);
  }
  // Also while moving around without loading the page again
  await page.getByRole('link', { name: 'Interviews', exact: true }).click();
  await expect(page).toHaveTitle('Interviews | Workeon');
  await page.goBack();
  await expect(page).toHaveTitle('Tara Title | Workeon');
});
