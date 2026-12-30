import axios from 'axios';
import { JobBoardsService } from '../../src/job-boards/job-boards.service';
import { MailboxService } from '../../src/job-boards/mailbox.service';
import { JobBoardSettingsService } from '../../src/job-boards/settings.service';
import { bearer, Harness, startHarness } from './harness';

const RESUME = (name: string, email: string) =>
  Buffer.from(`${name}\n${email}\n+49 170 1234567\n\nSkills: React, SQL`).toString('base64');

describe('job boards', () => {
  let h: Harness;
  let acme: { token: string; user: any };
  let globex: { token: string; user: any };
  let calls: any[];
  let telegram: (method: string, data: any) => any;
  let boards: JobBoardsService;

  const call = (method: 'get' | 'post' | 'put' | 'delete', url: string, body?: any, token = acme.token) =>
    h.http()[method](url).set(bearer(token)).send(body);
  const newJob = async (title: string, extra = {}) =>
    (await call('post', '/jobs', { title, description: 'Build things.\n\nWith <care>.', location: 'Pune, Maharashtra, India', ...extra }).expect(201)).body.data;
  const publish = (id: string, channels?: string[]) => call('put', `/jobs/${id}/post`, { channels }).expect(200);
  const at = async (id: string, board: string) =>
    (await call('get', `/job-boards/jobs/${id}`).expect(200)).body.data.find((b: any) => b.board === board);
  /** Publishing starts the work without waiting for it. */
  const settled = async (id: string, board: string, status: string) => {
    for (let i = 0; i < 60; i++) {
      const row = await at(id, board);
      if (row?.status === status) return row;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`${board} did not become ${status}: ${JSON.stringify(await at(id, board))}`);
  };
  const applications = async (query = '') => (await call('get', `/applications${query}`).expect(200)).body.data;
  const waiting = async () => (await call('get', '/job-boards/inbound').expect(200)).body.data;

  beforeAll(async () => {
    process.env.TELEGRAM_FOR = 'all';
    h = await startHarness();
    boards = h.app.get(JobBoardsService);
    acme = await h.registerCompany('Acme', 'owner@acme.test');
    globex = await h.registerCompany('Globex', 'owner@globex.test');
    jest.spyOn(axios, 'request').mockImplementation(async ({ url, data }: any) => {
      const method = url.split('/').pop();
      calls.push({ url, method, data });
      return { data: { result: telegram(method, data) } };
    });
  }, 60000);
  beforeEach(() => {
    calls = [];
    telegram = (method) =>
      ({
        getMe: { id: 9, username: 'acme_bot' },
        getChat: { type: 'channel', title: 'Acme jobs' },
        getChatMember: { status: 'administrator', can_post_messages: true },
      })[method] || { message_id: 41, chat: { username: 'acmejobs' } };
  });
  afterAll(() => {
    delete process.env.TELEGRAM_FOR;
    return h?.close();
  });

  it('offers Telegram only to the companies it is switched on for', async () => {
    const [{ domain }] = await h.db.query('select domain from tenants where id = $1', [globex.user.tenantId]);
    const offered = async (token: string) => JSON.stringify((await call('get', '/job-boards', undefined, token).expect(200)).body).includes('elegram');
    delete process.env.TELEGRAM_FOR;
    expect(await offered(acme.token)).toBe(false);
    await call('put', '/job-boards/telegram', { on: true, token: '9:secret', channel: '@x' }).expect(404);
    process.env.TELEGRAM_FOR = `someone, ${domain}`;
    expect([await offered(acme.token), await offered(globex.token)]).toEqual([false, true]);
    process.env.TELEGRAM_FOR = 'all';
    expect(await offered(acme.token)).toBe(true);
  });

  it('does not connect Telegram until the bot may post, and never shows the token', async () => {
    telegram = (method) => (method === 'getChatMember' ? { status: 'member' } : { id: 9, type: 'channel', username: 'acme_bot' });
    const refused = await call('put', '/job-boards/telegram', { on: true, token: '9:secret', channel: '@acmejobs' }).expect(400);
    expect(refused.body.message).toContain('administrator');
    telegram = (method) => (method === 'getChatMember' ? { status: 'administrator', can_post_messages: true } : { id: 9, type: 'channel' });
    const { body } = await call('put', '/job-boards/telegram', { on: true, token: '9:secret', channel: 'https://t.me/acmejobs' }).expect(200);
    expect(body.data.boards.find((b: any) => b.id === 'telegram')).toMatchObject({ on: true, auto: true, channel: '@acmejobs', hasToken: true });
    expect(JSON.stringify(body)).not.toContain('secret');
    const [{ settings }] = await h.db.query('select settings from tenants where id = $1', [acme.user.tenantId]);
    expect(settings).not.toContain('9:secret');
  });

  it('asks Telegram once more when it does not answer, but never sends twice', async () => {
    const silence = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
    const usual = telegram;
    let silent = 1;
    telegram = (method, data) => {
      if (silent-- > 0) throw silence;
      return usual(method, data);
    };
    const connect = () => call('put', '/job-boards/telegram', { on: true, channel: '@acmejobs' });
    await connect().expect(200);
    silent = 99;
    expect((await connect().expect(400)).body.message).toBe('Telegram did not answer. Please try again.');

    calls = [];
    const job = await newJob('Silent');
    await publish(job.id);
    expect((await settled(job.id, 'telegram', 'failed')).error).toContain('Check there whether the job appeared');
    expect(calls.map((c) => c.method)).toEqual(['sendMessage']);
    await call('delete', `/jobs/${job.id}`).expect(200);
  });

  it('posts a published job by itself, follows changes, and closes it', async () => {
    const job = await newJob('Data Engineer');
    await publish(job.id);
    expect(await settled(job.id, 'telegram', 'live')).toMatchObject({ url: 'https://t.me/acmejobs/41', chosen: true });
    const sent = calls.filter((c) => c.method === 'sendMessage');
    expect(sent).toHaveLength(1);
    expect(sent[0].data.text).toContain('With &lt;care&gt;.');
    expect(sent[0].data.text).toContain('source=telegram');

    calls = [];
    await boards.sync(job.id);
    await boards.tick();
    expect(calls).toHaveLength(0);

    await call('put', `/jobs/${job.id}`, { title: 'Senior Data Engineer' }).expect(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(calls.map((c) => c.method)).toEqual(['editMessageText']);

    calls = [];
    await call('put', `/jobs/${job.id}/close`).expect(200);
    await settled(job.id, 'telegram', 'removed');
    expect(calls[0].data).toMatchObject({ message_id: 41, text: expect.stringContaining('closed') });
  });

  it('says why a posting failed, retries only what can succeed, and never posts twice at once', async () => {
    telegram = () => {
      throw Object.assign(new Error('x'), { response: { status: 400, data: { description: 'Bad Request: chat not found' } } });
    };
    const job = await newJob('Cook');
    await publish(job.id);
    expect(await settled(job.id, 'telegram', 'failed')).toMatchObject({ error: 'Telegram refused: chat not found', retryAt: null });
    telegram = () => {
      throw Object.assign(new Error('x'), { response: { status: 502, data: {} } });
    };
    const again = (await call('post', `/job-boards/jobs/${job.id}/retry`).expect(200)).body.data.find((b: any) => b.board === 'telegram');
    expect(again.retryAt).not.toBeNull();
    telegram = () => ({ message_id: 50 });
    await h.db.query(`update job_postings set "retryAt" = now() - interval '1 minute' where "jobId" = $1`, [job.id]);
    calls = [];
    await Promise.all([boards.sync(job.id), boards.sync(job.id), boards.tick()]);
    await settled(job.id, 'telegram', 'live');
    expect(calls.filter((c) => c.method === 'sendMessage')).toHaveLength(1);
  });

  it('offers each board its own feed with only the jobs chosen for it', async () => {
    const domain = (await call('get', '/company').expect(200)).body.data.slug;
    for (const board of ['talent', 'linkedin']) await call('put', `/job-boards/${board}`, { on: true, auto: false }).expect(200);
    await call('put', '/job-boards/linkedin', { companyId: '1234' }).expect(200);
    const chosen = await newJob('Chosen One', { salaryMin: 10, salaryMax: 20, currency: 'INR' });
    const other = await newJob('Other One');
    await publish(chosen.id, ['talent', 'linkedin']);
    await publish(other.id, []);
    await settled(chosen.id, 'talent', 'listed');
    const feed = (path: string) => h.http().get(`/integrations/jobs/feed/${path}`);
    const talent = (await feed(`${domain}/talent`).expect(200)).text;
    expect(talent).toContain('Chosen One');
    expect(talent).not.toContain('Other One');
    expect(talent).toContain('<city><![CDATA[Pune]]></city><state><![CDATA[Maharashtra]]></state><country><![CDATA[IN]]></country>');
    expect(talent).toContain('<talent-apply-posturl>');
    expect((await feed(`${domain}/linkedin`).expect(200)).text).toContain(`<partnerJobId><![CDATA[${chosen.id}]]></partnerJobId>`);
    expect((await feed(`${domain}/jooble`).expect(200)).text).not.toContain('<job>');
    await feed(`${domain}/telegram`).expect(404);
    expect((await at(chosen.id, 'talent')).openedAt).toBeTruthy();
  });

  describe('applications from boards', () => {
    let job: any;
    let key: string;
    const deliver = (body: any, k = key) => h.http().post(`/job-boards/apply/${k}/talent`).send(body);
    const delivery = (id: string, email: string, jobId = job.id) => ({
      id,
      job: { jobId },
      applicant: { fullName: 'Asha Rao', email, resume: { file: { fileName: 'asha.txt', data: RESUME('Asha Rao', email) } } },
    });

    beforeAll(async () => {
      job = await newJob('Site Reliability Engineer', { skills: ['React'] });
      await publish(job.id, []);
      key = (await h.app.get(JobBoardSettingsService).get(acme.user.tenantId)).key;
    });

    it('become applicants with their source, once', async () => {
      await deliver(delivery('a1', 'asha@mail.test'), 'f'.repeat(48)).expect(404);
      expect((await deliver(delivery('a1', 'asha@mail.test')).expect(200)).body.status).toBe('added');
      expect((await deliver(delivery('a1', 'asha@mail.test')).expect(200)).body.status).toBe('added');
      expect((await deliver(delivery('a2', 'ASHA@mail.test')).expect(200)).body.status).toBe('duplicate');
      const found = await applications(`?jobId=${job.id}&source=talent&sort=match`);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatchObject({ source: 'talent', candidate: { firstName: 'Asha', email: 'asha@mail.test' } });
      const kept = await h.db.query(`select person, "fileId" from inbound_applications where status <> 'review'`);
      expect(kept.every((r: any) => r.person === null && r.fileId === null)).toBe(true);
    });

    it('wait for a person when something is unclear, only in their own company', async () => {
      const foreign = await call('post', '/jobs', { title: 'Foreign', description: 'x' }, globex.token).expect(201);
      expect((await deliver(delivery('b1', 'ben@mail.test', foreign.body.data.id)).expect(200)).body.status).toBe('review');
      const [row] = await waiting();
      expect(row).toMatchObject({ reason: 'It does not say which job this is for', boardName: 'Talent.com' });
      expect((await call('get', '/job-boards/inbound', undefined, globex.token).expect(200)).body.data).toEqual([]);
      const given = { jobId: job.id, firstName: 'Ben', lastName: 'Rao', email: 'ben@mail.test' };
      await call('post', `/job-boards/inbound/${row.id}/assign`, given, globex.token).expect(404);
      const { applicationId } = (await call('post', `/job-boards/inbound/${row.id}/assign`, given).expect(200)).body.data;
      const added = (await call('get', `/applications/${applicationId}`).expect(200)).body.data;
      expect(added).toMatchObject({ source: 'talent', candidate: { firstName: 'Ben' } });
      expect(added.candidate.resumes).toHaveLength(1);
      expect(await waiting()).toEqual([]);
    });

    it('are recognized in a mailbox by board, job and resume; other mail is left alone', async () => {
      const mailbox: any = h.app.get(MailboxService);
      const jobs = await h.db.query('select * from jobs where "tenantId" = $1 and status = $2', [acme.user.tenantId, 'posted']);
      const file = (name: string, email: string) => [{ filename: 'cv.txt', content: Buffer.from(RESUME(name, email), 'base64') }];
      const from = (address: string, name = '') => ({ value: [{ address, name }] });
      const take = (mail: any, id: string) => mailbox.take(acme.user.tenantId, { attachments: [], headers: new Map(), ...mail }, jobs, id, 'jobs@acme.test');
      await take({ from: from('info@naukri.com'), subject: 'New applicant for Site Reliability Engineer', attachments: file('MEERA NAIR', 'meera@mail.test') }, '1');
      await take({ from: from('jon@mail.test', 'Jon Vale'), to: from(`jobs+${job.id.slice(0, 8)}@acme.test`), subject: 'Hello', attachments: file('X', 'other@mail.test') }, '2');
      await take({ from: from('info@naukri.com'), subject: 'A resume for you', attachments: file('Lost Person', 'lost@mail.test') }, '3');
      await take({ from: from('friend@mail.test'), subject: 'Holiday pictures', attachments: file('Friend Name', 'f@mail.test') }, '4');
      await take({ from: from('info@naukri.com'), subject: 'Your weekly report on Site Reliability Engineer' }, '5');
      const found = await applications(`?jobId=${job.id}`);
      const by = (email: string) => found.find((a: any) => a.candidate.email === email);
      expect(by('meera@mail.test')).toMatchObject({ source: 'naukri', candidate: { firstName: 'Meera', lastName: 'Nair' } });
      expect(by('jon@mail.test')).toMatchObject({ source: 'email', candidate: { firstName: 'Jon' } });
      expect((await waiting()).map((w: any) => w.person.email)).toEqual(['lost@mail.test']);
    });

    it('refuses mail servers inside our own network', async () => {
      const { body } = await call('put', '/job-boards/mailbox', { host: '127.0.0.1', user: 'a', password: 'b' }).expect(400);
      expect(body.message).toContain('no mail server');
    });
  });
});
