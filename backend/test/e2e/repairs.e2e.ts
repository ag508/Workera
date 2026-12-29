import { CampaignsService } from '../../src/campaigns/campaigns.service';
import { WorkeraEmailService } from '../../src/email/workera-email.service';
import { InterviewsService } from '../../src/interviews/interviews.service';
import { bearer, Harness, PASSWORD, startHarness } from './harness';

const base64 = (text: string) => Buffer.from(text).toString('base64');
const inHours = (hours: number) => new Date(Date.now() + hours * 3600000).toISOString();

/** Faults that were found by using the app, so that they stay fixed. */
describe('repairs', () => {
  let h: Harness;
  let owner: { token: string; user: any };
  let cora: { token: string; candidate: any };
  let job: any;
  let sent: any[];

  const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, body?: any, token = owner.token) =>
    h.http()[method](url).set(bearer(token)).send(body);
  const mailTo = (address: string) => sent.filter((m) => m.to === address);
  const settle = () => new Promise((r) => setTimeout(r, 150));
  const apply = async (email: string, extra: object = {}, token?: string) => {
    const form = (await h.http().get(`/integrations/candidate/jobs/${job.id}/form`).expect(200)).body;
    const data = Object.fromEntries(form.fields.filter((f: any) => f.required && f.type !== 'file').map((f: any) => [f.id, f.options?.[0] ?? '1']));
    const request = h.http().post('/integrations/forms/submit');
    if (token) request.set(bearer(token));
    return request.send({ slug: form.slug, data: { ...data, firstName: 'Cora', lastName: 'Cole', email }, ...extra });
  };
  const applicationOf = async (email: string) =>
    (await call('get', `/applications?search=${encodeURIComponent(email)}`).expect(200)).body.data[0];

  beforeAll(async () => {
    h = await startHarness();
    owner = await h.registerCompany('Acme', 'owner@acme.test');
    job = (await call('post', '/jobs', { title: 'Engineer', description: 'Build.', skills: ['React'] }).expect(201)).body.data;
    await call('put', `/jobs/${job.id}/post`).expect(200);
    cora = await h.registerCandidate(owner.user.tenantId, 'cora@mail.test');
    jest.spyOn(h.app.get(WorkeraEmailService), 'sendEmail').mockImplementation(async (mail: any) => {
      sent.push(mail);
      return { success: true };
    });
    jest.spyOn(h.app.get(WorkeraEmailService), 'isReady').mockReturnValue(true);
  }, 60000);
  beforeEach(() => (sent = []));
  afterAll(() => h?.close());

  it('creates one application form when several people open the job first at once', async () => {
    const fresh = (await call('post', '/jobs', { title: 'Fresh', description: 'x' }).expect(201)).body.data;
    await call('put', `/jobs/${fresh.id}/post`).expect(200);
    const answers = await Promise.all(Array.from({ length: 6 }, () => h.http().get(`/integrations/candidate/jobs/${fresh.id}/form`)));
    expect(answers.map((a) => a.status)).toEqual(Array(6).fill(200));
    expect(new Set(answers.map((a) => a.body.slug)).size).toBe(1);
  });

  it('sends the resume from the profile when applying signed in', async () => {
    const text = 'Cora Cole\ncora@mail.test\n\nSkills\nReact, Figma\n\nExperience\nEngineer, Shop\n2019 - 2024';
    await call('post', '/integrations/candidate/resume/import', { resume: { fileName: 'cv.txt', contentBase64: base64(text) } }, cora.token).expect(200);
    await apply('cora@mail.test', {}, cora.token).then((r) => expect(r.status).toBeLessThan(300));
    await settle();
    const { id } = await applicationOf('cora@mail.test');
    const full = (await call('get', `/applications/${id}`).expect(200)).body.data;
    expect(full.candidate.resumes).toHaveLength(1);
    expect(full.candidate.resumes[0].experience[0]).toMatchObject({ position: 'Engineer', company: 'Shop' });
  });

  it('finds candidates by a skill', async () => {
    const { body } = await call('post', '/candidates/search', { searchTerm: 'figma' });
    const people = body.data ?? body;
    expect(JSON.stringify(people)).toContain('cora@mail.test');
  });

  it('refuses an empty file and says when a file has no text', async () => {
    const read = (contentBase64: string, fileName = 'cv.txt') => h.http().post('/integrations/candidate/resume/parse').send({ resume: { fileName, contentBase64 } });
    expect((await read(' ')).body.message).toContain('empty');
    expect((await read(base64('short'))).body.readable).toBe(false);
  });

  it('writes emails without blank fields, escapes names, and links back to this site', async () => {
    const { id } = await applicationOf('cora@mail.test');
    await call('put', `/applications/${id}/status`, { status: 'screening' }).expect(200);
    await call('post', `/applications/${id}/offer`, { compensation: '60,000 EUR <b>', startDate: inHours(900), responseDeadline: inHours(200) }).expect(201);
    const [news, offer] = mailTo('cora@mail.test');
    expect(news.html).toContain('In review');
    expect(offer.html).toContain('60,000 EUR &lt;b&gt;');
    expect(offer.html).toContain('Answer by');
    expect(offer.replyTo).toBe('owner@acme.test');
    for (const { html } of [news, offer]) {
      expect(html).not.toMatch(/undefined|\{\{|workera\.ai|href=""/);
      expect(html).toContain('/portal/applications?company=acme');
      expect(html).toContain('http://localhost:3000/privacy');
    }
  });

  it('tells the recruiter by email that the offer was accepted', async () => {
    const { id } = await applicationOf('cora@mail.test');
    await call('post', `/integrations/candidate/applications/${id}/offer-response`, { accept: true }, cora.token).expect((r) => expect(r.status).toBeLessThan(300));
    expect(mailTo('owner@acme.test')[0].subject).toBe('Offer accepted: Cora Cole');
  });

  describe('interviews', () => {
    let applicationId: string;
    let interviewer: any;
    const schedule = (over: object = {}) =>
      call('post', '/interviews', { applicationId, type: 'video', scheduledAt: inHours(72), interviewerId: interviewer.id, ...over }).expect(201);

    beforeAll(async () => {
      sent = [];
      await apply('ivy@mail.test').then((r) => expect(r.status).toBeLessThan(300));
      applicationId = (await applicationOf('ivy@mail.test')).id;
      const { body } = await call('post', '/users/invite', { email: 'kim@acme.test', firstName: 'Kim', lastName: 'Lee', role: 'viewer' }).expect(201);
      interviewer = body.data ?? body;
    });

    it('lets an invited person choose a password once', async () => {
      const given = { ...h.invitationFor('kim@acme.test'), password: PASSWORD };
      await h.http().post('/users/invitation/accept').send({ ...given, token: 'f'.repeat(64) }).expect(400);
      expect((await h.http().post('/users/invitation/accept').send(given).expect(200)).body.accessToken).toBeTruthy();
      await h.http().post('/users/invitation/accept').send(given).expect(400);
    });

    it('warns about a missing link and writes to the interviewer', async () => {
      const { body } = await schedule();
      expect(body.warning).toContain('no meeting link');
      expect(mailTo('kim@acme.test')[0].subject).toContain('You have an interview');
      const [invitation] = mailTo('ivy@mail.test');
      expect(invitation.html).toContain('Kim Lee');
      expect(invitation.html).toMatch(/60(<!-- -->)? minutes/);
      expect(invitation.html).not.toContain('Join the meeting');
      expect(invitation.replyTo).toBe('kim@acme.test');
      expect((await schedule({ meetingLink: 'https://meet.example.com/a' })).body.warning).toBeUndefined();
    });

    it('reminds a day ahead, once', async () => {
      const { id } = (await schedule({ meetingLink: 'https://meet.example.com/b' })).body.data;
      const interviews = h.app.get(InterviewsService);
      sent = [];
      await interviews.remindDue();
      expect(sent).toHaveLength(0);
      await h.db.query(`update interviews set "scheduledAt" = now() + interval '20 hours' where id = $1`, [id]);
      await Promise.all([interviews.remindDue(), interviews.remindDue()]);
      expect(mailTo('ivy@mail.test')).toHaveLength(1);
      expect(mailTo('ivy@mail.test')[0].html).toContain('https://meet.example.com/b');
    });
  });

  it('keeps star, archive and delete to the person who does it', async () => {
    const { id } = (await call('post', '/messages', { to: 'cora@mail.test', subject: 'Hello', content: 'Hi' }).expect(201)).body.data;
    const theirs = async () => (await call('get', '/integrations/candidate/messages', undefined, cora.token).expect(200)).body.data;
    const mine = async (query = '') => {
      const { body } = await call('get', `/messages${query}`).expect(200);
      return body.data ?? body.messages;
    };
    await call('put', `/messages/${id}/archive`).expect(200);
    expect(await mine()).toHaveLength(0);
    expect((await mine('?archived=true'))[0]).toMatchObject({ archived: true });
    expect(await theirs()).toHaveLength(1);
    await call('delete', `/messages/${id}`).expect(200);
    expect(await mine('?archived=true')).toHaveLength(0);
    await call('get', `/messages/${id}`).expect(404);
    expect(await theirs()).toHaveLength(1);
    await call('post', `/integrations/candidate/messages/${id}/reply`, { content: 'Still there?' }, cora.token).expect((r) => expect(r.status).toBeLessThan(300));
    expect(await mine()).toHaveLength(1);
    expect(JSON.stringify(await mine())).not.toContain('deletedBy');
  });

  it('pauses a scheduled campaign and lets it go on later', async () => {
    const created = await call('post', '/campaigns', { name: 'News', subject: 'Hi', textContent: 'Hello' }).expect(201);
    const { id } = created.body.data ?? created.body;
    const status = async () => {
      const { body } = await call('get', `/campaigns/${id}`).expect(200);
      return (body.data ?? body).status;
    };
    await call('post', `/campaigns/${id}/schedule`, { scheduledAt: inHours(5) }).expect(201);
    await call('post', `/campaigns/${id}/pause`).expect(201);
    await h.app.get(CampaignsService).tick();
    expect(await status()).toBe('paused');
    await call('post', `/campaigns/${id}/resume`).expect(201);
    expect(await status()).toBe('scheduled');
    await call('post', `/campaigns/${id}/pause`).expect(201);
    await h.db.query(`update email_campaigns set "scheduledAt" = now() - interval '1 minute' where id = $1`, [id]);
    await call('post', `/campaigns/${id}/resume`).expect(201);
    await h.app.get(CampaignsService).idle();
    expect(await status()).toBe('sent');
  });

  it('searches applicants only in the own company, whatever the address says', async () => {
    const other = await h.registerCompany('Globex', 'owner@globex.test');
    const url = `/jobs/${job.id}/applicants/ai-search?tenantId=${owner.user.tenantId}`;
    const theirs = await call('post', url, {}, other.token);
    expect(JSON.stringify(theirs.body)).not.toContain('cora@mail.test');
    expect(JSON.stringify((await call('post', url, {}).expect(201)).body)).toContain('cora@mail.test');
  });

  it('imports the good rows of a list and names the bad ones', async () => {
    const candidates = [
      { firstName: 'Ann', lastName: 'A', email: 'ann@mail.test' },
      { firstName: 'Bob', lastName: 'B', email: 'not-an-address' },
      { firstName: 'Cid', lastName: 'C', email: 'cid@mail.test' },
    ];
    const { body } = await call('post', '/candidates/bulk/import', { candidates }).expect(201);
    expect(body.data ?? body).toMatchObject({ imported: 2, failed: 1, errors: ['Row 3 (Bob B): the email address is missing or not valid'] });
  });
});
