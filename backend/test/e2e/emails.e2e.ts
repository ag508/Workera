import { EmailRetryService } from '../../src/email/email-retry.service';
import { WorkeraEmailService } from '../../src/email/workera-email.service';
import { bearer, Harness, startHarness } from './harness';

/** Only the provider is imitated here: everything from the request to its door is real. */
describe('emails that cannot be sent at once', () => {
  let h: Harness;
  let token: string;
  let answers: (() => any)[];
  const send = jest.fn();
  const down = () => ({ data: null, error: { statusCode: null, name: 'application_error', message: 'no connection' } });
  const refused = () => ({ data: null, error: { statusCode: 422, name: 'validation_error', message: 'not an address' } });

  const post = (url: string, body: any = {}) => h.http().post(url).set(bearer(token)).send(body);
  const get = async (url: string) => (await h.http().get(url).set(bearer(token)).expect(200)).body.data;
  const rows = () => h.db.query('SELECT * FROM outgoing_emails ORDER BY "createdAt"');
  const due = () => h.db.query('UPDATE outgoing_emails SET "nextTryAt" = now()');
  const run = () => h.app.get(EmailRetryService).run();
  const candidate = async (email: string) =>
    (await post('/candidates', { email, firstName: 'Nora', lastName: 'Keller' }).expect(201)).body.data.id;
  const write = (candidateIds: string[]) =>
    post('/candidates/bulk/email', { candidateIds, subject: 'Hello', message: 'Secret words' }).expect(201);
  const alerts = async () => h.db.query(`SELECT * FROM notifications WHERE type = 'alert'`);

  beforeAll(async () => {
    h = await startHarness();
    ({ token } = await h.registerCompany('Acme', 'owner@acme.test'));
    Object.assign(h.app.get(WorkeraEmailService), { provider: 'resend', resend: { emails: { send } } });
  }, 60000);
  beforeEach(async () => {
    answers = [];
    send.mockReset().mockImplementation(async () => (answers.shift() || (() => ({ data: { id: '1' }, error: null })))());
    await h.db.query('DELETE FROM outgoing_emails');
    await h.db.query('DELETE FROM notifications');
  });
  afterAll(() => h?.close());

  it('leaves nothing behind when all is well', async () => {
    const { body } = await write([await candidate('a@mail.test')]);
    expect(body.data).toEqual({ sent: 1, waiting: 0, failed: 0 });
    expect(await rows()).toHaveLength(0);
  });

  it('keeps them encrypted, waits, and sends each once', async () => {
    const ids = [await candidate('b1@mail.test'), await candidate('b2@mail.test')];
    answers = [down];
    expect((await write(ids)).body.data).toEqual({ sent: 0, waiting: 2, failed: 0 });
    // The second one does not have to fail as well before it waits.
    expect(send).toHaveBeenCalledTimes(1);
    const kept = await rows();
    expect(kept).toHaveLength(2);
    expect(JSON.stringify(kept)).not.toContain('Secret');
    const status = (await get('/integrations/status')).find((c: any) => c.provider === 'email');
    expect(status.waiting).toEqual({ count: 1, error: 'no connection' });

    await due();
    answers = [down];
    await run();
    expect(send).toHaveBeenCalledTimes(2);
    await due();
    await run();
    expect(await rows()).toHaveLength(0);
    const calls = send.mock.calls.map(([mail, { idempotencyKey }]) => `${mail.to} ${idempotencyKey}`);
    expect(calls).toHaveLength(4);
    expect(new Set(calls).size).toBe(2);
    expect(send.mock.calls.at(-1)[0].text).toContain('Secret words');
    expect(await alerts()).toHaveLength(0);
  });

  it('waits longer after each try', async () => {
    const id = await candidate('c@mail.test');
    answers = Array(8).fill(down);
    await write([id]);
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      const [{ nextTryAt }] = await rows();
      waits.push(Math.round((nextTryAt.getTime() - Date.now()) / 1000));
      await due();
      await run();
    }
    [10, 60, 300, 900, 3600, 10800, 10800].forEach((wait, i) => expect(Math.abs(waits[i] - wait)).toBeLessThan(5));
  });

  it('goes on after a server stopped in the middle', async () => {
    const id = await candidate('d@mail.test');
    answers = [() => Promise.reject(new Error('gone'))];
    await write([id]);
    await h.db.query(`UPDATE outgoing_emails SET attempts = 0, error = NULL, "nextTryAt" = now() + interval '4 minutes'`);
    await run();
    expect(send).toHaveBeenCalledTimes(1);
    await h.db.query(`UPDATE outgoing_emails SET "nextTryAt" = "nextTryAt" - interval '5 minutes'`);
    await run();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await rows()).toHaveLength(0);
  });

  it('is not sent twice by two servers', async () => {
    const id = await candidate('e@mail.test');
    answers = [down];
    await write([id]);
    await due();
    await Promise.all([run(), run(), run()]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('tells the author once when one is refused or too old', async () => {
    const ids = [await candidate('f1@mail.test'), await candidate('f2@mail.test')];
    answers = [refused, down];
    expect((await write(ids)).body.data).toEqual({ sent: 0, waiting: 1, failed: 1 });
    await h.db.query(`UPDATE outgoing_emails SET "keepUntil" = now(), "nextTryAt" = now()`);
    await run();
    await run();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await rows()).toHaveLength(0);
    const [alert, ...more] = await alerts();
    expect(more).toHaveLength(0);
    expect(alert.title).toBe('2 emails did not go out');
    expect(alert.description).toMatch(/f1@mail\.test.*f2@mail\.test|f2@mail\.test.*f1@mail\.test/);
  });

  it('drops what somebody no longer wants', async () => {
    const [left, gone] = [await candidate('g1@mail.test'), await candidate('g2@mail.test')];
    answers = [down];
    await write([left, gone]);
    await h.db.query(`UPDATE candidates SET "emailOptOut" = true WHERE id = $1`, [left]);
    await post('/candidates/bulk/delete', { candidateIds: [gone] }).expect(201);
    expect((await rows()).map((r: any) => r.to)).toEqual(['g1@mail.test']);
    await due();
    await run();
    expect(send).toHaveBeenCalledTimes(1);
    expect(await rows()).toHaveLength(0);
  });

  it('only sends the latest news about an interview, and not after it began', async () => {
    const candidateId = await candidate('i@mail.test');
    const job = (await post('/jobs', { title: 'Payroll Lead' }).expect(201)).body.data;
    await h.http().put(`/jobs/${job.id}/post`).set(bearer(token)).expect(200);
    const applicationId = (await post('/applications', { candidateId, jobId: job.id }).expect(201)).body.data.id;
    await h.db.query('DELETE FROM outgoing_emails');
    const scheduledAt = new Date(Date.now() + 2 * 86400000);
    send.mockImplementation(async () => down());
    const interview = (
      await post('/interviews', { applicationId, scheduledAt, durationMinutes: 30, type: 'phone', timezone: 'UTC' }).expect(201)
    ).body.data;
    const invited = await rows();
    expect(invited).toHaveLength(1);
    expect(invited[0].keepUntil).toEqual(scheduledAt);
    await h.http().put(`/interviews/${interview.id}/status`).set(bearer(token)).send({ status: 'cancelled' }).expect(200);
    const left = await rows();
    expect(left).toHaveLength(1);
    expect(left[0].id).not.toBe(invited[0].id);
    send.mockImplementation(async () => ({ data: { id: '1' }, error: null }));
    await due();
    await run();
    expect(send.mock.calls.at(-1)[0].subject).toContain('cancelled');
  });
});
