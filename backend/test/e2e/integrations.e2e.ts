import { ConnectionsService } from '../../src/integrations/connections.service';
import axios from 'axios';
import { bearer, Harness, startHarness } from './harness';

const inDays = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

describe('integrations', () => {
  let h: Harness;
  let acme: { token: string; user: any };
  let globex: { token: string; user: any };
  let calls: any[];
  let answer: (request: any) => any;
  let application: any;
  let job: any;

  const post = (url: string, body: any = {}, token = acme.token) =>
    h.http().post(url).set(bearer(token)).send(body);
  const status = async (provider: string) =>
    (await h.http().get('/integrations/status').set(bearer(acme.token)).expect(200)).body.data.find(
      (s: any) => s.provider === provider,
    );
  const connectGoogle = async () => {
    const { url } = (await post('/integrations/google-calendar/connect').expect(200)).body.data;
    return new URL(url);
  };

  beforeAll(async () => {
    h = await startHarness();
    acme = await h.registerCompany('Acme & Co', 'owner@acme.test');
    globex = await h.registerCompany('Globex', 'owner@globex.test');
    jest.spyOn(axios, 'request').mockImplementation(async (request: any) => {
      calls.push(request);
      return { data: answer(request) };
    });
    const candidate = (await post('/candidates', { email: 'c@mail.test', firstName: 'Cee', lastName: 'Dee' }).expect(201)).body.data;
    job = (await post('/jobs', { title: 'R&D <Lead>', description: 'Do ]]> things', location: 'Pune' }).expect(201)).body.data;
    await h.http().put(`/jobs/${job.id}/post`).set(bearer(acme.token)).send({}).expect(200);
    application = (await post('/applications', { candidateId: candidate.id, jobId: job.id }).expect(201)).body.data;
  }, 60000);
  beforeEach(() => {
    calls = [];
    answer = ({ url, method }) => {
      if (url.includes('zoom.us/oauth')) return { access_token: 'zoom-token' };
      if (url.includes('api.zoom.us')) return { id: 77, join_url: 'https://zoom.test/77', password: 'p' };
      if (url.includes('oauth2.googleapis')) return { access_token: 'g-token', refresh_token: 'g-refresh', expires_in: 3600 };
      if (method === 'POST') return { id: 'event1', hangoutLink: 'https://meet.test/abc' };
      return { summary: 'owner@acme.test' };
    };
  });
  afterAll(() => h?.close());

  const schedule = async (body: any) =>
    (await post('/interviews', { applicationId: application.id, type: 'video', scheduledAt: inDays(2), notes: 'secret note', ...body }).expect(201)).body;

  it('shows nothing as connected until it is', async () => {
    expect((await status('zoom')).connected).toBe(false);
    await post('/integrations/settings', { zoom: { clientId: 'only-an-id' }, googleCalendar: { clientId: 'gid' } }).expect(201);
    expect((await status('zoom')).connected).toBe(false);
    expect(await status('googleCalendar')).toMatchObject({ connected: false, ready: false });
    await post('/integrations/google-calendar/connect').expect(400);
    await post('/integrations/zoom/test').expect(400);
  });

  it('creates, moves and removes a Zoom meeting with the interview', async () => {
    await post('/integrations/settings', { zoom: { accountId: 'acc', clientId: 'id', clientSecret: 'sec' } }).expect(201);
    await post('/integrations/zoom/test').expect(200);
    const { data, warning } = await schedule({ videoPlatform: 'zoom' });
    expect(warning).toBeUndefined();
    expect(data.meetingLink).toBe('https://zoom.test/77');
    calls = [];
    await h.http().put(`/interviews/${data.id}/reschedule`).set(bearer(acme.token)).send({ newTime: inDays(4) }).expect(200);
    expect(calls.find((c) => c.method === 'PATCH').url).toContain('/meetings/77');
    calls = [];
    await h.http().put(`/interviews/${data.id}/status`).set(bearer(acme.token)).send({ status: 'cancelled' }).expect(200);
    expect(calls.find((c) => c.method === 'DELETE').url).toContain('/meetings/77');
  });

  it('connects Google only for the person who started it', async () => {
    await post('/integrations/settings', { googleCalendar: { clientId: 'gid', clientSecret: 'gsec' } }).expect(201);
    const url = await connectGoogle();
    const state = url.searchParams.get('state');
    expect(url.searchParams.get('client_id')).toBe('gid');
    await post('/integrations/google-calendar/complete', { code: 'c', state }, globex.token).expect(403);
    await post('/integrations/google-calendar/complete', { code: 'c', state: 'forged' }).expect(403);
    await post('/integrations/google-calendar/complete', { code: 'c', state }).expect(200);
    expect(await status('googleCalendar')).toMatchObject({ connected: true, account: 'owner@acme.test' });
    const settings = await h.http().get('/integrations/settings').set(bearer(acme.token)).expect(200);
    expect(JSON.stringify(settings.body)).not.toMatch(/g-token|g-refresh|gsec/);
  });

  it('stores secrets encrypted, also those from before', async () => {
    const raw = async () => {
      const [{ settings }] = await h.db.query('select settings from tenants where id = $1', [acme.user.tenantId]);
      return typeof settings === 'string' ? JSON.parse(settings) : settings;
    };
    const { zoom, googleCalendar } = (await raw()).integrations;
    expect(zoom.clientId).toBe('id');
    for (const secret of [zoom.clientSecret, googleCalendar.clientSecret, googleCalendar.accessToken, googleCalendar.refreshToken]) {
      expect(secret).toMatch(/^enc:/);
    }

    const before = await raw();
    before.integrations.zoom.clientSecret = 'sec';
    await h.db.query('update tenants set settings = $1 where id = $2', [JSON.stringify(before), acme.user.tenantId]);
    const connections = h.app.get(ConnectionsService);
    await connections.onModuleInit();
    expect((await raw()).integrations.zoom.clientSecret).toMatch(/^enc:/);
    expect(await connections.zoom(acme.user.tenantId)).toEqual({ accountId: 'acc', clientId: 'id', clientSecret: 'sec' });
    expect((await connections.google(acme.user.tenantId)).clientSecret).toBe('gsec');
  });

  it('adds a calendar entry with a Meet link and without internal notes', async () => {
    const { data, warning } = await schedule({ videoPlatform: 'google_meet' });
    expect(warning).toBeUndefined();
    expect(data.meetingLink).toBe('https://meet.test/abc');
    const created = calls.find((c) => c.method === 'POST' && c.url.includes('/events'));
    expect(created.data.attendees).toEqual([{ email: 'c@mail.test' }]);
    expect(JSON.stringify(created)).not.toContain('secret note');
  });

  it('keeps the interview when the calendar fails, and says so', async () => {
    answer = () => {
      throw new Error('503');
    };
    const { data, warning } = await schedule({ videoPlatform: 'google_meet' });
    expect(data.id).toBeTruthy();
    expect(warning).toMatch(/Google Calendar.*Add a meeting link/);
  });

  it('forgets a connection when asked', async () => {
    await h.http().delete('/integrations/googleCalendar').set(bearer(acme.token)).expect(200);
    expect((await status('googleCalendar')).connected).toBe(false);
    await h.http().delete('/integrations/everything').set(bearer(acme.token)).expect(400);
  });

  it('publishes open jobs as a feed that job boards can read', async () => {
    const [{ domain }] = await h.db.query('select domain from tenants where id = $1', [acme.user.tenantId]);
    const res = await h.http().get(`/integrations/jobs/feed/${domain}?source=indeed`).expect(200);
    expect(res.headers['content-type']).toContain('application/xml');
    expect(res.text).toContain('<title><![CDATA[R&D <Lead>]]></title>');
    expect(res.text).toContain(`/jobs/${job.id}?source=indeed`);
    expect(res.text).toContain('<p>Do ]]&gt; things</p>');
    await h.http().get('/integrations/jobs/feed/nobody').expect(404);
  });
});
