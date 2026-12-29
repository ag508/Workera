import { ConnectionsService } from '../../src/integrations/connections.service';
import { bearer, Harness, PASSWORD, startHarness } from './harness';

const DEMO_TENANT = '11111111-1111-1111-1111-111111111111';

describe('foundation: identity, tenancy, validation', () => {
  let h: Harness;
  let acme: { token: string; user: any };
  let globex: { token: string; user: any };
  let candidate: { token: string; candidate: any };

  beforeAll(async () => {
    h = await startHarness();
    acme = await h.registerCompany('Acme', 'owner@acme.test');
    globex = await h.registerCompany('Globex', 'owner@globex.test');
    candidate = await h.registerCandidate(acme.user.tenantId, 'cand@mail.test');
  }, 60000);

  afterAll(() => h?.close());

  describe('registration', () => {
    it('gives each company its own tenant and makes the founder an admin', () => {
      expect(acme.user.tenantId).toBeTruthy();
      expect(acme.user.tenantId).not.toBe(globex.user.tenantId);
      expect(acme.user.role).toBe('admin');
      expect(acme.user.password).toBeUndefined();
    });

    it('ignores a client-supplied tenant', async () => {
      const email = 'sneaky@mail.test';
      await h.http().post('/users/otp/request-register').send({ email, firstName: 'S' }).expect(200);
      const res = await h
        .http()
        .post('/users/otp/verify-register')
        .send({
          email,
          password: PASSWORD,
          firstName: 'S',
          lastName: 'N',
          otpCode: h.otpFor(email),
          tenantId: acme.user.tenantId,
        })
        .expect(201);
      expect(res.body.user.tenantId).not.toBe(acme.user.tenantId);
    });

    it('has no OTP-free registration route', () =>
      h
        .http()
        .post('/users/register')
        .send({ email: 'x@x.test', password: PASSWORD, firstName: 'X', lastName: 'X' })
        .expect(404));

    it('rejects an email that is already registered before sending a code', () =>
      h
        .http()
        .post('/users/otp/request-register')
        .send({ email: 'OWNER@acme.test', firstName: 'X' })
        .expect(409));

    it('rejects a short password', async () => {
      const email = 'short@mail.test';
      await h.http().post('/users/otp/request-register').send({ email, firstName: 'S' }).expect(200);
      await h
        .http()
        .post('/users/otp/verify-register')
        .send({ email, password: 'abc', firstName: 'S', lastName: 'N', otpCode: h.otpFor(email) })
        .expect(400);
    });
  });

  describe('login', () => {
    it('works without a tenant and ignores email case', async () => {
      const res = await h
        .http()
        .post('/users/login')
        .send({ email: 'Owner@Acme.test', password: PASSWORD })
        .expect(200);
      expect(res.body.user.email).toBe('owner@acme.test');
      expect(res.body.user.password).toBeUndefined();
    });

    it('rejects a missing password with 400', () =>
      h.http().post('/users/login').send({ email: 'owner@acme.test' }).expect(400));

    it('rejects a deactivated user', async () => {
      const other = await h.registerCompany('Initech', 'owner@initech.test');
      await h.db.query('update users set "isActive" = false where id = $1', [other.user.id]);
      await h
        .http()
        .post('/users/login')
        .send({ email: 'owner@initech.test', password: PASSWORD })
        .expect(401);
    });

    it('resets a password with an emailed code', async () => {
      const email = 'owner@reset.test';
      await h.registerCompany('Reset Co', email);
      await h.http().post('/users/otp/request-password-reset').send({ email }).expect(200);
      await h
        .http()
        .post('/users/otp/reset-password')
        .send({ email, otpCode: h.otpFor(email), newPassword: 'N3wPassword!' })
        .expect(200);
      await h.http().post('/users/login').send({ email, password: PASSWORD }).expect(401);
      await h.http().post('/users/login').send({ email, password: 'N3wPassword!' }).expect(200);
    });

    it('does not store the code in plaintext', async () => {
      const email = 'plain@mail.test';
      await h.http().post('/users/otp/request-register').send({ email, firstName: 'P' }).expect(200);
      const [row] = await h.db.query('select code from otps where email = $1', [email]);
      expect(row.code).not.toBe(h.otpFor(email));
    });
  });

  describe('acting as yourself', () => {
    it('returns the logged-in user from /users/me', async () => {
      const res = await h.http().get('/users/me').set(bearer(globex.token)).expect(200);
      expect(res.body.id).toBe(globex.user.id);
    });

    it('writes onboarding to the logged-in user only', async () => {
      await h
        .http()
        .put('/users/onboarding/profile')
        .set(bearer(globex.token))
        .send({ firstName: 'Renamed' })
        .expect(200);
      const rows = await h.db.query('select id from users where "firstName" = $1', ['Renamed']);
      expect(rows.map((r: any) => r.id)).toEqual([globex.user.id]);
    });
  });

  describe('tenant isolation', () => {
    let secretId: string;

    beforeAll(async () => {
      const res = await h
        .http()
        .post('/candidates')
        .set(bearer(globex.token))
        .send({ email: 'secret@globex.test', firstName: 'Secret', lastName: 'Person' })
        .expect(201);
      secretId = res.body.data.id;
      expect(res.body.data.tenantId).toBe(globex.user.tenantId);
    });

    it('ignores a tenantId in the query', async () => {
      const res = await h
        .http()
        .get(`/candidates?tenantId=${globex.user.tenantId}`)
        .set(bearer(acme.token))
        .expect(200);
      expect(res.body.data).toEqual([]);
    });

    it('ignores a tenantId in the body', async () => {
      const res = await h
        .http()
        .post('/jobs')
        .set(bearer(acme.token))
        .send({ title: 'Planted', tenantId: globex.user.tenantId })
        .expect(201);
      expect(res.body.data.tenantId).toBe(acme.user.tenantId);
    });

    it('does not reveal another tenant record by id', async () => {
      const res = await h.http().get(`/candidates/${secretId}`).set(bearer(acme.token));
      expect(JSON.stringify(res.body)).not.toContain('secret@globex.test');
    });
  });

  describe('access control', () => {
    it.each([
      '/jobs',
      '/interviews',
      '/interviews/upcoming',
      '/analytics/dashboard',
      '/activity-feed',
      '/notifications',
      '/candidates',
      '/applications',
    ])('requires a login for GET %s', (path) =>
      h.http().get(`${path}?tenantId=${DEMO_TENANT}`).expect(401),
    );

    it.each(['/users', '/candidates', '/jobs', '/messages', '/integrations/settings', '/interviews'])(
      'refuses a candidate token on GET %s',
      (path) => h.http().get(path).set(bearer(candidate.token)).expect(403),
    );

    it('refuses a recruiter token on candidate routes', () =>
      h.http().get('/integrations/candidate/profile').set(bearer(acme.token)).expect(403));

    it('returns the calling candidate, whatever id is asked for', async () => {
      const other = await h.registerCandidate(acme.user.tenantId, 'victim@mail.test');
      const res = await h
        .http()
        .get(`/integrations/candidate/profile?candidateId=${other.candidate.id}`)
        .set(bearer(candidate.token))
        .expect(200);
      expect(res.body.id).toBe(candidate.candidate.id);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|resetPasswordToken|emailVerificationToken/);
    });

    it('limits integration settings to admins', async () => {
      await h.db.query(`update users set role = 'recruiter' where id = $1`, [globex.user.id]);
      const login = await h
        .http()
        .post('/users/login')
        .send({ email: 'owner@globex.test', password: PASSWORD })
        .expect(200);
      await h
        .http()
        .get('/integrations/settings')
        .set(bearer(login.body.accessToken))
        .expect(403);
    });

    it('masks stored secrets and keeps them when the mask is saved back', async () => {
      const post = (body: any) =>
        h.http().post('/integrations/settings').set(bearer(acme.token)).send(body).expect(201);
      await post({ zoom: { clientId: 'public-id', clientSecret: 'super-secret-value' } });
      const read = await h
        .http()
        .get('/integrations/settings')
        .set(bearer(acme.token))
        .expect(200);
      expect(JSON.stringify(read.body)).not.toContain('super-secret-value');
      expect(read.body.zoom.clientId).toBe('public-id');
      await post(read.body);
      const { clientSecret } = (await h.app.get(ConnectionsService).stored(acme.user.tenantId)).zoom;
      expect(clientSecret).toBe('super-secret-value');
    });

    it('has no route that wipes the database', async () => {
      await h.http().delete('/seed').set(bearer(acme.token)).expect(404);
      await h.http().post('/seed/reseed').set(bearer(acme.token)).expect(404);
    });
  });

  it('accepts the demo company, whose id is not a strict UUID', () =>
    h.http().get(`/integrations/candidate/jobs?tenantId=${DEMO_TENANT}`).expect(200));

  describe('request bodies reach the handler', () => {
    it('stores every job field', async () => {
      const job = {
        title: 'Nurse',
        description: 'Ward work',
        location: 'Pune',
        department: 'Care',
        employmentType: 'part_time',
        workModel: 'onsite',
        salaryMin: 100,
        salaryMax: 200,
        currency: 'INR',
        skills: ['triage'],
        requirements: ['licence'],
      };
      const res = await h.http().post('/jobs').set(bearer(acme.token)).send(job).expect(201);
      expect(res.body.data).toMatchObject({ ...job, status: 'draft' });
    });

    it('names the missing field instead of returning 500', async () => {
      const res = await h.http().post('/jobs').set(bearer(acme.token)).send({}).expect(400);
      expect(JSON.stringify(res.body.message)).toContain('title');
    });

    it('returns 404 for an unknown job', () =>
      h.http().get(`/jobs/${DEMO_TENANT}`).set(bearer(acme.token)).expect(404));

    it('writes a job description for the requested title', async () => {
      const res = await h
        .http()
        .post('/ai/generate-jd')
        .set(bearer(acme.token))
        .send({ jobTitle: 'Nurse' })
        .expect(201);
      expect(res.body.data.jobDescription).toContain('Nurse');
      expect(res.body.data.jobDescription).not.toContain('undefined');
    });

    it('accepts a request body over 100 KB', async () => {
      const res = await h
        .http()
        .post('/jobs')
        .set(bearer(acme.token))
        .send({ title: 'Long', description: 'x'.repeat(200_000) });
      expect(res.status).toBe(201);
    });

    it('sends messages as the logged-in user', async () => {
      const res = await h
        .http()
        .post('/messages')
        .set(bearer(acme.token))
        .send({
          to: 'cand@mail.test',
          subject: 'Hi',
          content: 'Hello',
          senderEmail: 'ceo@bigcorp.test',
          senderName: 'Spoofed',
        })
        .expect(201);
      expect(res.body.data.senderEmail).toBe('owner@acme.test');
    });

    it('lets an admin change what the careers page shows', async () => {
      const save = (body: object) => h.http().put('/company').set(bearer(acme.token)).send(body);
      const { body } = await save({ name: 'Acme Labs', tagline: 'Good work', logoUrl: '' }).expect(200);
      expect(body.data).toMatchObject({ name: 'Acme Labs', tagline: 'Good work', logoUrl: null });
      const site = await h.http().get(`/integrations/candidate/company/${body.data.slug}`).expect(200);
      expect(site.body).toMatchObject({ name: 'Acme Labs', tagline: 'Good work' });
      await save({ name: '' }).expect(400);
      await save({ name: 'Acme', logoUrl: 'javascript:alert(1)' }).expect(400);
      const other = await h.http().get('/company').set(bearer(globex.token)).expect(200);
      expect(other.body.data.name).toBe('Globex');
    });
  });
});
