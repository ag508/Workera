import { CampaignsService } from '../../src/campaigns/campaigns.service';
import { WorkeraEmailService } from '../../src/email/workera-email.service';
import { bearer, Harness, startHarness } from './harness';

const text = (value: string) => ({
  fileName: 'cv.txt',
  contentBase64: Buffer.from(value).toString('base64'),
});
const later = (hours: number) => new Date(Date.now() + hours * 3600000).toISOString();

describe('campaigns, analytics, search and privacy', () => {
  let h: Harness;
  let acme: { token: string; user: any };
  let globex: { token: string; user: any };
  let job: any;
  const ids: Record<string, string> = {};
  const apps: Record<string, string> = {};
  let sent: any[] = [];
  let ready = true;
  let failFor = '';

  const as = (token: string) => ({
    get: (url: string) => h.http().get(url).set(bearer(token)),
    post: (url: string, body: any = {}) => h.http().post(url).set(bearer(token)).send(body),
    put: (url: string, body: any = {}) => h.http().put(url).set(bearer(token)).send(body),
    delete: (url: string) => h.http().delete(url).set(bearer(token)),
  });
  const me = () => as(acme.token);

  beforeAll(async () => {
    h = await startHarness();
    const email = h.app.get(WorkeraEmailService);
    jest.spyOn(email, 'isReady').mockImplementation(() => ready);
    const accept = async (options: any) => {
      if (options.to === failFor) return { success: false, error: 'mailbox full' };
      sent.push(options);
      return { success: true };
    };
    jest.spyOn(email, 'sendEmail').mockImplementation(accept);
    jest.spyOn(email, 'sendOnce').mockImplementation(accept);
    acme = await h.registerCompany('Acme', 'owner@acme.test');
    globex = await h.registerCompany('Globex', 'owner@globex.test');
    const people = {
      asha: ['Asha', 'Rao', ['React', 'TypeScript'], 'Pune'],
      bo: ['Bo', 'Lind', ['Java', 'Spring'], 'Oslo'],
      cy: ['Cy', 'Young <b>', ['React'], 'Pune'],
    } as const;
    for (const [key, [firstName, lastName, skills, location]] of Object.entries(people)) {
      const res = await me()
        .post('/candidates', { email: `${key}@mail.test`, firstName, lastName, skills, location })
        .expect(201);
      ids[key] = res.body.data.id;
    }
    await as(globex.token)
      .post('/candidates', { email: 'zed@mail.test', firstName: 'Zed', lastName: 'React', skills: ['React'] })
      .expect(201);
    await me()
      .post(`/candidates/${ids.bo}/resume`, { resume: text('Payments engineer. Built Kafka pipelines for banks.') })
      .expect(201);
    const created = await me().post('/jobs', { title: 'Frontend Engineer', skills: ['React', 'TypeScript'] }).expect(201);
    job = (await me().put(`/jobs/${created.body.data.id}/post`).expect(200)).body.data;
    for (const key of Object.keys(people)) {
      const res = await me().post('/applications', { candidateId: ids[key], jobId: job.id }).expect(201);
      apps[key] = res.body.data.id;
    }
  }, 60000);

  beforeEach(() => {
    sent = [];
    ready = true;
    failFor = '';
  });
  afterAll(() => h?.close());

  describe('campaigns', () => {
    const draft = (over: any = {}) => ({
      name: 'Autumn',
      subject: 'Hello {{firstName}}',
      textContent: 'Dear {{firstName}} {{lastName}},\n\nWe are hiring.',
      ...over,
    });
    const create = async (over: any = {}) =>
      (await me().post('/campaigns', draft(over)).expect(201)).body.data;
    const show = async (id: string) => (await me().get(`/campaigns/${id}`).expect(200)).body.data;
    const send = async (id: string) => {
      const res = await me().post(`/campaigns/${id}/send`).expect(201);
      await h.app.get(CampaignsService).idle();
      return res.body.data;
    };

    it('previews who would receive it', async () => {
      const count = async (criteria: any) =>
        (await me().post('/campaigns/audience', criteria).expect(201)).body.data.total;
      expect(await count({})).toBe(3);
      expect(await count({ skills: ['react'] })).toBe(2);
      expect(await count({ location: 'oslo' })).toBe(1);
      expect(await count({ jobIds: [job.id], applicationStatus: ['applied'] })).toBe(3);
      expect(await count({ candidateIds: [ids.bo] })).toBe(1);
    });

    it('sends to each person once, personalised and safely escaped', async () => {
      const { id } = await create({ recipientCriteria: { skills: ['React'] } });
      expect(await send(id)).toMatchObject({ status: 'sending', totalRecipients: 2 });
      expect(await show(id)).toMatchObject({ status: 'sent', sentCount: 2, failedCount: 0 });
      expect(sent.map((m) => m.to).sort()).toEqual(['asha@mail.test', 'cy@mail.test']);
      const cy = sent.find((m) => m.to === 'cy@mail.test');
      expect(cy.subject).toBe('Hello Cy');
      expect(cy.html).toContain('Young &lt;b&gt;');
      expect(cy.unsubscribeUrl).toContain('/unsubscribe');
      await me().post(`/campaigns/${id}/send`).expect(400);
    });

    it('counts failures honestly and says who failed', async () => {
      failFor = 'bo@mail.test';
      const { id } = await create();
      await send(id);
      expect(await show(id)).toMatchObject({ status: 'sent', sentCount: 2, failedCount: 1 });
      const list = (await me().get(`/campaigns/${id}/recipients`).expect(200)).body.data;
      expect(list.find((r: any) => r.status === 'failed')).toMatchObject({ email: 'bo@mail.test', error: 'mailbox full' });
    });

    it('refuses to pretend when email is not set up or nobody matches', async () => {
      const empty = await create({ recipientCriteria: { skills: ['COBOL'] } });
      await me().post(`/campaigns/${empty.id}/send`).expect(400);
      ready = false;
      const { id } = await create();
      const res = await me().post(`/campaigns/${id}/send`).expect(400);
      expect(res.body.message).toMatch(/email/i);
      expect((await show(id)).status).toBe('draft');
    });

    it('sends scheduled campaigns when they are due', async () => {
      const { id } = await create();
      await me().post(`/campaigns/${id}/schedule`, { scheduledAt: later(-1) }).expect(400);
      await me().post(`/campaigns/${id}/schedule`, { scheduledAt: later(1) }).expect(201);
      const campaigns = h.app.get(CampaignsService);
      await campaigns.tick();
      expect((await show(id)).status).toBe('scheduled');
      await h.db.query(`update email_campaigns set "scheduledAt" = now() - interval '1 minute' where id = $1`, [id]);
      await campaigns.tick();
      await campaigns.idle();
      expect(await show(id)).toMatchObject({ status: 'sent', sentCount: 3 });
    });

    it('stops while paused and continues without repeats', async () => {
      const { id } = await create();
      const email = h.app.get(WorkeraEmailService);
      const first = sent;
      (email.sendOnce as jest.Mock).mockImplementationOnce(async (options: any) => {
        first.push(options);
        await me().post(`/campaigns/${id}/pause`).expect(201);
        return { success: true };
      });
      await send(id);
      expect(await show(id)).toMatchObject({ status: 'paused', sentCount: 1 });
      await me().post(`/campaigns/${id}/resume`).expect(201);
      await h.app.get(CampaignsService).idle();
      expect(await show(id)).toMatchObject({ status: 'sent', sentCount: 3 });
      expect(new Set(sent.map((m) => m.to)).size).toBe(3);
    });

    it('waits while the provider cannot be reached, and can still be stopped', async () => {
      const { id } = await create();
      const sendOnce = h.app.get(WorkeraEmailService).sendOnce as jest.Mock;
      const keys: string[] = [];
      sendOnce.mockImplementationOnce(async (_: any, key: string) => {
        keys.push(key);
        return { success: false, later: true, error: 'no connection' };
      });
      await send(id);
      expect(sent).toHaveLength(0);
      expect(await show(id)).toMatchObject({ status: 'sending', sentCount: 0, failedCount: 0 });
      const list = (await me().get(`/campaigns/${id}/recipients`).expect(200)).body.data;
      expect(list.filter((r: any) => r.error === 'no connection' && r.status === 'pending')).toHaveLength(1);
      await me().post(`/campaigns/${id}/pause`).expect(201);
      const campaigns = h.app.get(CampaignsService);
      await campaigns.tick();
      await campaigns.idle();
      expect(sent).toHaveLength(0);
      await me().post(`/campaigns/${id}/resume`).expect(201);
      await campaigns.idle();
      expect(await show(id)).toMatchObject({ status: 'sent', sentCount: 3, failedCount: 0 });
      expect(sendOnce.mock.calls.filter(([, key]) => key === keys[0])).toHaveLength(2);
    });

    it('respects people who unsubscribed', async () => {
      const { id } = await create({ recipientCriteria: { candidateIds: [ids.bo] } });
      await send(id);
      const token = new URL(sent[0].unsubscribeUrl).searchParams.get('token');
      await h.http().post('/campaigns/unsubscribe').send({ token: `${token}x` }).expect(400);
      await h.http().post('/campaigns/unsubscribe').send({ token }).expect(200);
      expect((await me().post('/campaigns/audience', {})).body.data.total).toBe(2);
      const bulk = await me()
        .post('/candidates/bulk/email', { candidateIds: [ids.bo, ids.asha], subject: 'Hi', message: 'x' })
        .expect(201);
      expect(bulk.body.data).toMatchObject({ sent: 1, failed: 1 });
      const email = sent.at(-1);
      expect(email).toMatchObject({ onBehalfOf: 'Acme', unsubscribeUrl: expect.stringContaining(ids.asha) });
      expect(email.text).toContain(email.unsubscribeUrl);
    });

    it('belongs to one company', async () => {
      const { id } = await create();
      await as(globex.token).get(`/campaigns/${id}`).expect(404);
      await as(globex.token).post(`/campaigns/${id}/send`).expect(404);
      await as(globex.token).delete(`/campaigns/${id}`).expect(404);
      await me().delete(`/campaigns/${id}`).expect(200);
    });
  });

  describe('analytics', () => {
    const move = (key: string, status: string) => me().put(`/applications/${apps[key]}/status`, { status }).expect(200);
    const report = async (query = '') => (await me().get(`/analytics/report${query}`).expect(200)).body.data;

    it('counts everyone who reached a stage, including people rejected later', async () => {
      await move('asha', 'interview');
      await move('asha', 'offer');
      await move('asha', 'hired');
      await move('bo', 'interview');
      await move('bo', 'rejected');
      const { funnel } = await report();
      const reached = Object.fromEntries(funnel.map((s: any) => [s.stage, s.count]));
      expect(reached).toMatchObject({ applied: 3, interview: 2, offer: 1, hired: 1 });
      expect(funnel.find((s: any) => s.stage === 'offer').conversion).toBe(50);
    });

    it('does not count a hire that was undone', async () => {
      await move('cy', 'hired');
      await move('cy', 'screening');
      const { funnel, timeToHire } = await report();
      expect(funnel.find((s: any) => s.stage === 'hired').count).toBe(1);
      expect(timeToHire).toMatchObject({ hires: 1, averageDays: 0 });
    });

    it('returns every day of the period, and nothing where nothing is known', async () => {
      const data = await report(`?days=30&jobId=${job.id}`);
      expect(data.trend).toHaveLength(30);
      expect(data.trend[29].count).toBe(3);
      expect(data.offers).toMatchObject({ sent: 0, acceptanceRate: null });
      expect(data.sources).toEqual([expect.objectContaining({ source: 'recruiter', applications: 3, hired: 1 })]);
      expect(data.jobs[0]).toMatchObject({ jobId: job.id, applications: 3, hired: 1 });
      expect(data).not.toHaveProperty('costPerHire');
    });

    it('is separate for each company', async () => {
      const other = (await as(globex.token).get('/analytics/report').expect(200)).body.data;
      expect(other.funnel[0].count).toBe(0);
      const mine = (await me().get('/analytics/dashboard').expect(200)).body.data;
      expect(mine).toMatchObject({ totalCandidates: 3, activeJobs: 1, totalApplications: 3 });
    });
  });

  describe('search', () => {
    it('ranks candidates by what matches, from skills and resumes', async () => {
      const react = (await me().post('/search/candidates', { query: 'React TypeScript developer' }).expect(201)).body.data;
      expect(react.mode).toBe('keyword');
      expect(react.results[0].candidate.id).toBe(ids.asha);
      expect(react.results[0].matched).toEqual(expect.arrayContaining(['react', 'typescript']));
      expect(JSON.stringify(react)).not.toContain('Zed');
      const kafka = (await me().post('/search/candidates', { query: 'kafka' }).expect(201)).body.data;
      expect(kafka.results.map((r: any) => r.candidate.id)).toEqual([ids.bo]);
      const none = (await me().post('/search/candidates', { query: 'java' }).expect(201)).body.data;
      expect(none.results).toHaveLength(1); // not JavaScript, not everyone
    });

    it('finds people, jobs and requisitions from one box', async () => {
      const res = (await me().get('/search?q=front').expect(200)).body.data;
      expect(res.jobs[0].id).toBe(job.id);
      expect((await me().get('/search?q=asha').expect(200)).body.data.candidates[0].id).toBe(ids.asha);
      expect((await as(globex.token).get('/search?q=asha').expect(200)).body.data.candidates).toEqual([]);
    });
  });

  describe('honest assistance without an AI key', () => {
    it('labels a template as a template', async () => {
      const res = await me().post('/ai/generate-jd', { jobTitle: 'Nurse', requirements: ['Night shifts'] }).expect(201);
      expect(res.body.data.source).toBe('template');
      expect(res.body.data.jobDescription).toContain('Night shifts');
      expect(res.body.data.jobDescription).not.toMatch(/health insurance|3\+ years/i);
    });

    it('scores a candidate against the job, or says it cannot', async () => {
      await me().post(`/candidates/${ids.asha}/analyze`, { jobId: job.id }).expect(400); // no resume yet
      await me().post(`/candidates/${ids.asha}/resume`, { resume: text('Asha Rao asha@mail.test React developer') }).expect(201);
      const { data } = (await me().post(`/candidates/${ids.asha}/analyze`, { jobId: job.id }).expect(201)).body;
      expect(data).toMatchObject({ method: 'skills', strengths: ['React'], gaps: ['TypeScript'] });
      expect(data.matchScore).toBeLessThan(85);
    });
  });

  describe('audit log', () => {
    it('records who changed what, without the contents', async () => {
      const res = await me().get('/audit?limit=200').expect(200);
      const entry = res.body.data.find((l: any) => l.entityId === apps.asha && l.action === 'update');
      expect(entry).toMatchObject({ userEmail: 'owner@acme.test', entityType: 'applications' });
      expect(JSON.stringify(res.body)).not.toContain('Passw0rd');
      expect(JSON.stringify(res.body)).not.toContain('bo@mail.test');
      expect((await me().get(`/audit?entityId=${ids.asha}`).expect(200)).body.data.length).toBeGreaterThan(0);
      expect(JSON.stringify((await as(globex.token).get('/audit')).body)).not.toContain('owner@acme.test');
    });
  });

  describe('privacy', () => {
    const left = async (needle: string) => {
      const tables = await h.db.query(
        `select table_name from information_schema.tables where table_schema = 'public'`,
      );
      const found: string[] = [];
      for (const { table_name: table } of tables) {
        const [{ n }] = await h.db.query(`select count(*)::int n from "${table}" t where t::text ilike $1`, [`%${needle}%`]);
        if (n) found.push(table);
      }
      return found;
    };

    it('exports and erases a candidate completely, account included', async () => {
      const { token } = await h.registerCandidate(acme.user.tenantId, 'dana.uniq@mail.test');
      const form = await h.http().get(`/integrations/candidate/jobs/${job.id}/form`).expect(200);
      await h
        .http()
        .post('/integrations/forms/submit')
        .send({
          slug: form.body.slug,
          source: 'linkedin',
          data: { firstName: 'Danauniq', lastName: 'Quill', email: 'dana.uniq@mail.test', workAuthorization: 'Yes', yearsExperience: 2 },
          resume: text('Danauniq Quill dana.uniq@mail.test React'),
        })
        .expect(201);
      const found = await me().post('/candidates/search', { searchTerm: 'danauniq' }).expect(201);
      const { id } = found.body.data[0];
      const list = (await me().get(`/applications?candidateId=${id}`)).body.data;
      expect(list[0].source).toBe('linkedin');
      await me()
        .post(`/applications/${list[0].id}/offer`, { compensation: '1', startDate: later(900), responseDeadline: later(100) })
        .expect(201);
      await me().post('/messages', { to: 'dana.uniq@mail.test', subject: 'Hi', content: 'Hello Danauniq' }).expect(201);

      const mine = await as(token).get('/gdpr/me/export').expect(200);
      expect(mine.body.data.applications).toHaveLength(1);
      expect(JSON.stringify(mine.body)).not.toContain('passwordHash');
      const out = await me().get(`/gdpr/candidates/${id}/export`).expect(200);
      expect(out.body.data).toMatchObject({ candidate: { email: 'dana.uniq@mail.test' } });
      expect(out.body.data.resumes).toHaveLength(1);

      await as(globex.token).delete(`/gdpr/candidates/${id}`).expect(404);
      await as(token).delete(`/gdpr/candidates/${id}`).expect(403);
      expect((await left('danauniq')).length).toBeGreaterThan(3);
      await me().delete(`/gdpr/candidates/${id}`).expect(200);
      expect(await left('danauniq')).toEqual([]);
      expect(await left('dana.uniq')).toEqual([]);
      await as(token).get('/integrations/candidate/profile').expect(401);
    });

    it('lets a candidate erase themselves', async () => {
      const { token } = await h.registerCandidate(acme.user.tenantId, 'erin.uniq@mail.test');
      await as(token).delete('/gdpr/me').expect(200);
      expect(await left('erin.uniq')).toEqual([]);
    });

    it('reports data past its retention period', async () => {
      await h.db.query(`update candidates set "updatedAt" = now() - interval '3 years' where id = $1`, [ids.cy]);
      const res = (await me().get('/gdpr/retention-report').expect(200)).body.data;
      expect(res).toMatchObject({ totalCandidates: 3, olderThan2Years: 1, olderThan5Years: 0 });
      expect(res.candidates.map((c: any) => c.id)).toEqual([ids.cy]);
    });
  });
});
