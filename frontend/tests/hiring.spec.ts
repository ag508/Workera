import { expect, test } from '@playwright/test';
import { api, codeFor, PASSWORD, RESUME, toast, unique, visitor, watch } from './helpers';

/** The whole reason the product exists: from an empty account to a hired person. */
test('a company goes from registration to a signed offer', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const healthy = watch(page);
  const id = unique();
  const admin = `admin-${id}@example.com`;
  const manager = `sam-${id}@example.com`;
  const person = `cora-${id}@example.com`;
  const dialog = page.getByRole('dialog');

  await test.step('register and set up the company', async () => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Create a company account' }).first().click();
    await page.getByLabel('Company').fill(`Hiring ${id}`);
    await page.getByLabel('First name').fill('Ada');
    await page.getByLabel('Last name').fill('Admin');
    await page.getByLabel('Work email').fill(admin);
    await page.getByRole('button', { name: 'Send me a code' }).click();
    await page.getByLabel('Code').fill(await codeFor(admin));
    await page.getByLabel('Choose a password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Open Workera' }).click();
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Ada/ })).toBeVisible();
    await expect(page.getByText('Start with a job')).toBeVisible();
  });

  await test.step('set up the organization', async () => {
    await page.goto('/dashboard/settings?tab=organization');
    const add = async (kind: string, fields: Record<string, string>) => {
      await page.getByRole('button', { name: `Add ${kind}` }).click();
      for (const [label, value] of Object.entries(fields)) await dialog.getByLabel(label, { exact: true }).fill(value);
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByRole('cell', { name: fields.Name, exact: true }).first()).toBeVisible();
    };
    await page.getByRole('button', { name: 'Add department' }).click();
    await dialog.getByLabel('Name', { exact: true }).fill('Engineering');
    await dialog.getByLabel('Code').fill('ENG');
    await dialog.getByLabel('Head').selectOption({ label: 'Ada Admin' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Led by Ada Admin')).toBeVisible();
    await add('location', { Name: 'Berlin', Code: 'BER', 'City (optional)': 'Berlin' });
    await add('job grade', { Name: 'Senior', Code: 'S1', Level: '3', 'Salary from': '80000', 'Salary to': '120000' });
    await add('cost center', { Name: 'Engineering hiring', Code: 'CC1', Budget: '500000' });
  });

  await test.step('approve in every role, and invite a hiring manager', async () => {
    await page.getByRole('tab', { name: 'Team' }).click();
    await page.getByRole('button', { name: 'Edit Ada Admin' }).click();
    for (const role of ['HR partner', 'Finance', 'Department head', 'Executive']) await dialog.getByLabel(role).check();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await toast(page, 'Saved');
    await page.getByRole('button', { name: 'Invite someone' }).click();
    await dialog.getByLabel('First name').fill('Sam');
    await dialog.getByLabel('Last name').fill('Manager');
    await dialog.getByLabel('Work email').fill(manager);
    await dialog.getByLabel('Role').selectOption('hiring_manager');
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(manager)).toBeVisible();
  });

  const sam = await visitor(browser);
  const samHealthy = watch(sam);
  let requisition = '';
  await test.step('the manager chooses a password and requests a position', async () => {
    await sam.goto('/forgot-password');
    await sam.getByLabel('Work email').fill(manager);
    await sam.getByRole('button', { name: 'Send me a code' }).click();
    await expect(sam.getByLabel('New password')).toBeVisible();
    await sam.getByLabel('Code').fill(await codeFor(manager));
    await sam.getByLabel('New password').fill(PASSWORD);
    await sam.getByRole('button', { name: 'Set password' }).click();
    await expect(sam.getByText('Your new password is set')).toBeVisible();
    await sam.getByLabel('Work email').fill(manager);
    await sam.getByLabel('Password').fill(PASSWORD);
    await sam.getByRole('button', { name: 'Sign in' }).click();
    await expect(sam.getByRole('heading', { name: /, Sam/ })).toBeVisible();

    await sam.goto('/dashboard/requisitions/new');
    await sam.getByLabel('Job title').fill('Senior TypeScript Engineer');
    await sam.getByLabel('Department').selectOption({ label: 'Engineering' });
    await sam.getByLabel('Location').selectOption({ label: 'Berlin' });
    await sam.getByLabel('Job grade').selectOption({ label: 'Senior (S1)' });
    await expect(sam.getByLabel('Salary to')).toHaveValue('120000');
    await sam.getByLabel('Cost center').selectOption({ label: 'Engineering hiring' });
    await expect(sam.getByText('Submitting reserves $120,000')).toBeVisible();
    await sam.getByLabel('Justification').fill('The hiring product has grown to three teams, and nobody owns its foundations. This position takes over the shared code and its quality.');
    await sam.getByLabel('Skills').fill('TypeScript, React, PostgreSQL');
    await sam.getByLabel('Job description').fill('You own the foundations of our hiring product.');
    await sam.getByRole('button', { name: 'Save draft' }).click();
    await expect(sam.getByRole('heading', { name: 'Senior TypeScript Engineer' })).toBeVisible();
    await expect(sam.getByText('Who will approve')).toBeVisible();
    requisition = sam.url();
    await sam.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(sam.getByText('Waiting for approval')).toBeVisible();
  });

  await test.step('the approvals are given one after the other', async () => {
    await page.goto('/dashboard');
    await page.getByRole('link', { name: /Decide on Senior TypeScript Engineer/ }).click();
    const waiting = page.getByRole('heading', { name: 'This waits for your decision' });
    await expect(waiting).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reject' })).toBeDisabled();
    for (let step = 0; step < 6 && (await waiting.isVisible()); step++) {
      const answered = page.waitForResponse((r) => r.url().includes('/decision'));
      await page.getByRole('button', { name: 'Approve', exact: true }).click();
      await answered;
      await page.waitForLoadState('networkidle');
    }
    await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();
  });

  let careers = '';
  await test.step('the job is published and appears on the careers page', async () => {
    await page.getByRole('button', { name: 'Publish the job' }).click();
    await toast(page, 'Job published');
    await page.getByRole('link', { name: 'Open the job' }).click();
    const link = page.getByRole('link', { name: 'View as a candidate' });
    careers = (await link.getAttribute('href'))!;
  });

  const cora = await visitor(browser);
  const coraHealthy = watch(cora);
  await test.step('someone applies with a resume', async () => {
    await cora.goto(careers.replace(/\/jobs\/.*/, '') + '?source=linkedin');
    await cora.getByRole('link', { name: /Senior TypeScript Engineer/ }).click();
    await cora.getByRole('link', { name: 'Apply for this job' }).first().click();
    await cora.getByLabel('Resume').setInputFiles(RESUME);
    await expect(cora.getByText('We filled in your details')).toBeVisible();
    await expect(cora.getByLabel('First name')).toHaveValue('Cora');
    await cora.getByLabel('Email').fill(person);
    await cora.getByLabel('Years of experience').fill('7');
    await cora.getByLabel(/authorized to work/).selectOption({ index: 1 });
    await cora.getByRole('button', { name: 'Send application' }).click();
    await expect(cora.getByRole('heading', { name: 'Your application has arrived' })).toBeVisible();
  });

  await test.step('she follows it in the portal', async () => {
    await cora.getByRole('link', { name: 'Follow it online' }).click();
    await expect(cora.getByLabel('Email')).toHaveValue(person);
    await cora.getByLabel('First name').fill('Cora');
    await cora.getByLabel('Last name').fill('Candidate');
    await cora.getByRole('button', { name: 'Send me a code' }).click();
    await cora.getByLabel('Code').fill(await codeFor(person));
    await cora.getByLabel('Choose a password').fill(PASSWORD);
    await cora.getByRole('button', { name: 'Create account' }).click();
    await expect(cora.getByRole('heading', { name: 'Senior TypeScript Engineer' })).toBeVisible();
    await expect(cora.getByText('Received')).toBeVisible();
  });

  await test.step('the team screens, interviews and gives feedback', async () => {
    await page.goto('/dashboard');
    await page.getByRole('link', { name: /1\s*Applied/ }).click();
    await expect(page.getByRole('cell', { name: 'LinkedIn' })).toBeVisible();
    await page.getByRole('link', { name: 'Cora Candidate' }).click();
    await page.getByRole('button', { name: 'Start screening' }).click();
    await page.getByRole('button', { name: 'Shortlist', exact: true }).click();
    await page.getByRole('button', { name: 'Schedule interview' }).click();
    await dialog.getByLabel('Interviewer', { exact: true }).selectOption({ label: 'Sam Manager' });
    await dialog.getByLabel(/Meeting link/).fill('https://meet.example.com/cora');
    await dialog.getByRole('button', { name: 'Schedule and invite' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/60 minutes with Sam Manager/)).toBeVisible();

    await cora.goto('/portal/interviews');
    await expect(cora.getByRole('link', { name: 'Join' })).toHaveAttribute('href', 'https://meet.example.com/cora');

    await sam.goto('/dashboard/interviews?mine=1');
    await sam.getByRole('button', { name: 'More' }).click();
    await sam.getByRole('menuitem', { name: 'Give feedback' }).click();
    const form = sam.getByRole('dialog');
    await form.getByLabel('Rating').selectOption('5');
    await form.getByLabel('Would you hire them?').selectOption('Strong yes');
    await form.getByLabel('Strengths').fill('Clear thinking\nKnows TypeScript well');
    await form.getByRole('button', { name: 'Save feedback' }).click();
    await toast(sam, 'Feedback saved');
  });

  await test.step('messages go both ways', async () => {
    await page.getByRole('button', { name: 'Message', exact: true }).click();
    await dialog.getByLabel('Message').fill('We enjoyed the conversation. More soon.');
    await dialog.getByRole('button', { name: 'Send message' }).click();
    await toast(page, 'Message sent');
    await cora.goto('/portal/messages');
    await cora.getByText('Your application for Senior TypeScript Engineer').click();
    await cora.getByLabel('Reply').fill('Thank you, I did too!');
    await cora.getByRole('button', { name: 'Send reply' }).click();
    await toast(cora, 'Reply sent');
    await page.goto('/dashboard/inbox');
    await page.getByRole('button', { name: /Your application for Senior TypeScript Engineer/ }).click();
    await expect(page.getByRole('listitem').getByText('Thank you, I did too!').last()).toBeVisible();
  });

  await test.step('the offer is sent, accepted and closes the loop', async () => {
    await page.goto('/dashboard/applications?status=interview');
    await page.getByRole('link', { name: 'Cora Candidate' }).click();
    await expect(page.getByText('Clear thinking, Knows TypeScript well')).toBeVisible();
    await page.getByRole('button', { name: 'Make an offer' }).click();
    await dialog.getByLabel('Compensation').fill('$115,000 per year');
    await dialog.getByRole('button', { name: 'Send offer' }).click();
    await expect(page.getByText('Waiting for an answer')).toBeVisible();

    await cora.goto('/portal/applications');
    await expect(cora.getByText('$115,000 per year')).toBeVisible();
    await cora.getByRole('button', { name: 'Accept offer' }).click();
    await expect(cora.getByText('You accepted this offer')).toBeVisible();

    await page.goto(requisition);
    await expect(page.getByText('1 of 1 hired')).toBeVisible();
    await expect(page.getByText('Filled', { exact: true })).toBeVisible();
    await page.goto('/dashboard/requisitions/budget');
    await expect(page.getByText(/\$1\d\d,000 used, \$0 reserved/)).toBeVisible();
    await page.goto('/dashboard/analytics');
    await expect(page.getByText('Median of 1 hire')).toBeVisible();
    const gone = await cora.goto(careers);
    expect(gone?.status()).toBe(404);
  });

  healthy();
  samHealthy();
  coraHealthy();
});

test('a rejected requisition can be changed and submitted again', async ({ page }) => {
  const { company } = await import('./helpers');
  const { token } = await company(page);
  const me = await api('/users/me', token);
  await api(`/users/${me.id}`, token, { approvalRoles: ['HRBP', 'FINANCE', 'DEPT_HEAD', 'EXECUTIVE'] }, 'PATCH');
  const colleague = await api('/users/invite', token, { email: `kim-${unique()}@example.com`, firstName: 'Kim', lastName: 'Lead', role: 'hiring_manager' });
  const [unit] = await api('/organization/business-units', token);
  const department = await api('/organization/departments', token, { code: 'D1', name: 'Sales', businessUnitId: unit.id, headUserId: me.id });
  const place = await api('/organization/locations', token, { code: 'L1', name: 'Paris' });
  const grade = await api('/organization/job-grades', token, { code: 'G1', name: 'Mid', level: 2, salaryMin: 40000, salaryMax: 60000 });
  const center = await api('/organization/cost-centers', token, { code: 'C1', name: 'Sales hiring', budgetAmount: 100000 });
  const start = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const requisition = await api('/requisitions', token, {
    jobTitle: 'Account Manager', requisitionType: 'REPLACEMENT', departmentId: department.id, locationId: place.id, jobGradeId: grade.id, costCenterId: center.id,
    hiringManagerId: colleague.id, salaryMin: 45000, salaryMax: 55000, targetStartDate: start,
  });

  await page.goto(`/dashboard/requisitions/${requisition.id}`);
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  const comment = page.getByLabel(/^Comment/);
  await expect(comment).toBeVisible();
  await comment.fill('Too expensive for this grade');
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('Rejected: Too expensive for this grade')).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Salary to').fill('50000');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('$45,000 to $50,000')).toBeVisible();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(page.getByText('Waiting for approval')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Cancel requisition' }).click();
  await page.getByRole('dialog').getByLabel('Reason').fill('No longer needed');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel requisition' }).click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
});
