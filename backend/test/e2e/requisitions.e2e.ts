import { ApprovalWorkflowService } from '../../src/requisitions/approval-workflow.service';
import { bearer, Harness, PASSWORD, startHarness } from './harness';

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe('requisitions', () => {
  let h: Harness;
  let owner: { token: string; user: any };
  let outsider: { token: string; user: any };
  const people: Record<string, { id: string; token: string }> = {};
  const org: Record<string, any> = {};

  const as = (token: string) => ({
    get: (url: string) => h.http().get(url).set(bearer(token)),
    post: (url: string, body: any = {}) => h.http().post(url).set(bearer(token)).send(body),
    put: (url: string, body: any = {}) => h.http().put(url).set(bearer(token)).send(body),
    delete: (url: string) => h.http().delete(url).set(bearer(token)),
    patch: (url: string, body: any = {}) => h.http().patch(url).set(bearer(token)).send(body),
  });
  const admin = () => as(owner.token);
  const by = (name: string) => as(people[name].token);

  async function hire(name: string, role: string, approvalRoles: string[] = []) {
    const email = `${name}@acme.test`;
    const invited = await admin()
      .post('/users/invite', { email, firstName: name, lastName: 'Lee', role })
      .expect(201);
    const { id } = invited.body.data ?? invited.body.user ?? invited.body;
    if (approvalRoles.length) {
      await admin().patch(`/users/${id}`, { approvalRoles }).expect(200);
    }
    await h
      .http()
      .post('/users/otp/reset-password')
      .send({ email, otpCode: h.otpFor(email), newPassword: PASSWORD })
      .expect(200);
    const login = await h.http().post('/users/login').send({ email, password: PASSWORD });
    people[name] = { id, token: login.body.accessToken };
  }

  const draft = (over: any = {}) => ({
    jobTitle: 'Backend Engineer',
    jobDescription: 'Own the billing service.',
    skills: ['Node.js', 'PostgreSQL'],
    departmentId: org.department.id,
    locationId: org.location.id,
    jobGradeId: org.grade.id,
    costCenterId: org.costCenter.id,
    hiringManagerId: people.mia.id,
    recruiterId: people.ravi.id,
    salaryMin: 80000,
    salaryMax: 90000,
    headcount: 1,
    targetStartDate: inDays(30),
    ...over,
  });
  const create = async (over: any = {}) =>
    (await by('mia').post('/requisitions', draft(over)).expect(201)).body.data;
  const submit = async (id: string) =>
    (await by('mia').post(`/requisitions/${id}/submit`).expect(201)).body.data;
  const decide = (name: string, id: string, decision: string, extra: any = {}) =>
    by(name).post(`/requisitions/${id}/decision`, { decision, ...extra });
  const show = async (id: string) => (await admin().get(`/requisitions/${id}`).expect(200)).body.data;
  const budget = async () =>
    (await admin().get('/requisitions/budget').expect(200)).body.data.costCenters.find(
      (c: any) => c.id === org.costCenter.id,
    );
  const approved = async (over: any = {}) => {
    const { id } = await create(over);
    await submit(id);
    await decide('hana', id, 'APPROVE').expect(201);
    await decide('dev', id, 'APPROVE').expect(201);
    return show(id);
  };

  beforeAll(async () => {
    h = await startHarness();
    owner = await h.registerCompany('Acme', 'owner@acme.test');
    outsider = await h.registerCompany('Globex', 'owner@globex.test');
    await hire('mia', 'hiring_manager');
    await hire('ravi', 'recruiter');
    await hire('hana', 'viewer', ['HRBP']);
    await hire('finn', 'viewer', ['FINANCE']);
    await hire('dev', 'hiring_manager');
    await hire('eve', 'viewer', ['EXECUTIVE']);
    await hire('vic', 'viewer');
  }, 90000);

  afterAll(() => h?.close());

  describe('setting up the organisation', () => {
    const add = async (kind: string, body: any) =>
      (await admin().post(`/organization/${kind}`, body).expect(201)).body.data;

    it('gives a new company a business unit and the standard approval rules', async () => {
      const units = (await admin().get('/organization/business-units').expect(200)).body.data;
      expect(units).toHaveLength(1);
      org.unit = units[0];
      const rules = (await admin().get('/organization/approval-rules').expect(200)).body.data;
      expect(rules.map((r: any) => r.code)).toEqual(['R001', 'R002', 'R003', 'R004', 'R005', 'R006']);
    });

    it('lets an admin add departments, locations, grades and cost centers', async () => {
      org.department = await add('departments', {
        code: 'ENG',
        name: 'Engineering',
        businessUnitId: org.unit.id,
        headUserId: people.dev.id,
      });
      org.location = await add('locations', { code: 'BLR', name: 'Bengaluru', city: 'Bengaluru', country: 'India' });
      org.grade = await add('job-grades', { code: 'L4', name: 'Senior', level: 4, salaryMin: 70000, salaryMax: 130000 });
      org.topGrade = await add('job-grades', { code: 'L8', name: 'VP', level: 8, salaryMin: 200000, salaryMax: 400000 });
      org.costCenter = await add('cost-centers', { code: 'CC1', name: 'Engineering 2026', budgetAmount: 1000000 });
      expect(org.grade.salaryMid).toBe(100000);
      expect(org.costCenter.fiscalYear).toBe(new Date().getFullYear());
    });

    it('refuses duplicate codes, foreign references and bad bands', async () => {
      const a = admin();
      await a.post('/organization/locations', { code: 'BLR', name: 'Again' }).expect(409);
      await a.post('/organization/job-grades', { code: 'X', name: 'X', level: 1, salaryMin: 9, salaryMax: 1 }).expect(400);
      await a.post('/organization/departments', { code: 'X', name: 'X' }).expect(400);
      await a
        .post('/organization/departments', { code: 'X', name: 'X', businessUnitId: org.unit.id, headUserId: outsider.user.id })
        .expect(400);
      await as(outsider.token).put(`/organization/locations/${org.location.id}`, { name: 'Mine' }).expect(404);
    });

    it('is readable by the team and changeable only by admins', async () => {
      await by('ravi').get('/organization/departments').expect(200);
      await by('ravi').post('/organization/locations', { code: 'Z', name: 'Z' }).expect(403);
    });

    it('never lets a client set spent budget', async () => {
      const res = await admin()
        .put(`/organization/cost-centers/${org.costCenter.id}`, { usedAmount: 5, name: 'Engineering' })
        .expect(200);
      expect(res.body.data).toMatchObject({ name: 'Engineering', usedAmount: 0 });
    });
  });

  describe('drafting', () => {
    it('creates a numbered draft with real names on the hiring team', async () => {
      const one = await create();
      const two = await create();
      expect(one.requisitionNumber).toMatch(/^REQ-\d{4}-00001$/);
      expect(two.requisitionNumber).toMatch(/-00002$/);
      expect(one).toMatchObject({
        status: 'DRAFT',
        hiringManagerName: 'mia Lee',
        recruiterName: 'ravi Lee',
        businessUnitId: org.unit.id,
        salaryMax: 90000,
      });
      expect(one.hiringTeam.map((m: any) => m.userEmail).sort()).toEqual(['mia@acme.test', 'ravi@acme.test']);
    });

    it('gives simultaneous drafts different numbers', async () => {
      const made = await Promise.all([1, 2, 3, 4].map(() => create()));
      expect(new Set(made.map((r) => r.requisitionNumber)).size).toBe(4);
    });

    it('validates input and the salary band', async () => {
      const mia = by('mia');
      await mia.post('/requisitions', { jobTitle: 'x' }).expect(400);
      await mia.post('/requisitions', draft({ salaryMin: 10 })).expect(400);
      await mia.post('/requisitions', draft({ salaryMax: 500000 })).expect(400);
      await mia.post('/requisitions', draft({ headcount: 0 })).expect(400);
      await mia.post('/requisitions', draft({ hiringManagerId: outsider.user.id })).expect(400);
    });

    it('cannot be approved by editing the status', async () => {
      const { id } = await create();
      const res = await by('mia').put(`/requisitions/${id}`, { status: 'APPROVED', jobTitle: 'New title' }).expect(200);
      expect(res.body.data).toMatchObject({ status: 'DRAFT', jobTitle: 'New title' });
    });

    it('keeps viewers and other companies out', async () => {
      const { id } = await create();
      await by('vic').post('/requisitions', draft()).expect(403);
      await by('vic').put(`/requisitions/${id}`, { jobTitle: 'x' }).expect(403);
      await by('dev').put(`/requisitions/${id}`, { jobTitle: 'x' }).expect(403);
      await as(outsider.token).get(`/requisitions/${id}`).expect(404);
      await as(outsider.token).get(`/requisitions/${id}/audit`).expect(404);
    });

    it('deletes a draft that was never submitted', async () => {
      const { id } = await create();
      await by('mia').delete(`/requisitions/${id}`).expect(204);
      await admin().get(`/requisitions/${id}`).expect(404);
    });

    it('filters, searches and pages the list', async () => {
      const res = await admin()
        .get('/requisitions?status=DRAFT&search=backend&page=1&limit=2&createdAfter=2020-01-01')
        .expect(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta.total).toBeGreaterThan(2);
    });
  });

  describe('approval chain', () => {
    const chain = async (over: any) => {
      const { id } = await create(over);
      const res = await by('mia').get(`/requisitions/${id}/approval-preview`).expect(200);
      return res.body.data.map((a: any) => `${a.approvalLevel}:${a.approverRole}:${a.approverName.split(' ')[0]}`);
    };

    it('always needs HR and the department head', async () => {
      expect(await chain({})).toEqual(['1:HRBP:hana', '2:DEPT_HEAD:dev']);
    });
    it('adds finance above three quarters of the band', async () => {
      expect(await chain({ salaryMax: 120000 })).toEqual(['1:HRBP:hana', '2:FINANCE:finn', '3:DEPT_HEAD:dev']);
    });
    it('adds finance once for new headcount', async () => {
      expect(await chain({ salaryMax: 120000, requisitionType: 'NEW_HEADCOUNT' })).toHaveLength(3);
    });
    it('adds an executive for five or more hires', async () => {
      expect(await chain({ headcount: 5 })).toContain('3:EXECUTIVE:eve');
    });
    it('adds an executive for senior grades', async () => {
      const levels = await chain({ jobGradeId: org.topGrade.id, salaryMin: 200000, salaryMax: 250000 });
      expect(levels).toContain('3:EXECUTIVE:eve');
    });
  });

  describe('submitting and approving', () => {
    let id: string;

    it('blocks submission when something is missing', async () => {
      const early = await create({ targetStartDate: inDays(3) });
      await by('mia').post(`/requisitions/${early.id}/submit`).expect(400);
      const unjustified = await create({ requisitionType: 'NEW_HEADCOUNT', justification: 'need' });
      await by('mia').post(`/requisitions/${unjustified.id}/submit`).expect(400);
    });

    it('blocks submission over budget and reserves nothing', async () => {
      const big = await create({ headcount: 20 });
      const res = await by('mia').post(`/requisitions/${big.id}/submit`).expect(400);
      expect(res.body.message).toMatch(/budget/i);
      expect((await show(big.id)).status).toBe('DRAFT');
      expect((await budget()).reserved).toBe(0);
    });

    it('reserves budget and tells the first approver', async () => {
      ({ id } = await create({ headcount: 2 }));
      const res = await submit(id);
      expect(res).toMatchObject({ status: 'PENDING_APPROVAL', currentApprovalLevel: 1, totalApprovalLevels: 2 });
      expect(await budget()).toMatchObject({ total: 1000000, reserved: 180000, available: 820000 });
      const bell = await by('hana').get('/notifications').expect(200);
      expect(JSON.stringify(bell.body)).toContain(res.requisitionNumber);
      expect(JSON.stringify((await by('vic').get('/notifications')).body)).not.toContain(res.requisitionNumber);
    });

    it('shows it only in the current approver’s queue', async () => {
      const queue = async (name: string) =>
        (await by(name).get('/requisitions/approvals/queue').expect(200)).body.data.map((q: any) => q.requisition.id);
      expect(await queue('hana')).toContain(id);
      expect(await queue('dev')).not.toContain(id);
    });

    it('accepts decisions only from the current approver', async () => {
      await decide('mia', id, 'APPROVE').expect(403);
      await decide('dev', id, 'APPROVE').expect(403);
      await decide('hana', id, 'REJECT').expect(400); // needs a reason
    });

    it('delegates to a colleague by name', async () => {
      await decide('hana', id, 'DELEGATE', { delegateTo: people.vic.id, comments: 'On leave' }).expect(201);
      await decide('hana', id, 'APPROVE').expect(403);
      const res = await decide('vic', id, 'APPROVE').expect(201);
      expect(res.body.data.currentApprovalLevel).toBe(2);
      expect(res.body.data.approvals.find((a: any) => a.delegatedFromUserId).approverName).toBe('vic Lee');
    });

    it('creates one linked draft job when fully approved', async () => {
      const res = await decide('dev', id, 'APPROVE').expect(201);
      expect(res.body.data).toMatchObject({ status: 'APPROVED', job: { status: 'draft' } });
      const job = (await admin().get(`/jobs/${res.body.data.jobId}`).expect(200)).body.data;
      expect(job).toMatchObject({
        title: 'Backend Engineer',
        salaryMin: 80000,
        salaryMax: 90000,
        employmentType: 'full_time',
        department: 'Engineering',
        requisitionId: id,
      });
      expect(job.location).toContain('Bengaluru');
    });

    it('keeps an audit trail with names and reasons', async () => {
      const log = (await admin().get(`/requisitions/${id}/audit`).expect(200)).body.data;
      expect(log.map((l: any) => l.action).sort()).toEqual(['APPROVE', 'APPROVE', 'CREATE', 'DELEGATE', 'SUBMIT']);
      expect(log.find((l: any) => l.action === 'DELEGATE')).toMatchObject({ changedByName: 'hana Lee' });
      expect(log.find((l: any) => l.action === 'DELEGATE').actionDescription).toContain('On leave');
    });

    it('lets one person holding two consecutive levels approve once', async () => {
      const made = await as(outsider.token).get('/organization/business-units');
      const o = as(outsider.token);
      const make = async (kind: string, body: any) => (await o.post(`/organization/${kind}`, body).expect(201)).body.data;
      const d = await make('departments', { code: 'D', name: 'D', businessUnitId: made.body.data[0].id });
      const l = await make('locations', { code: 'L', name: 'L' });
      const g = await make('job-grades', { code: 'G', name: 'G', level: 1, salaryMin: 1, salaryMax: 1000 });
      const c = await make('cost-centers', { code: 'C', name: 'C', budgetAmount: 1000 });
      const r = await o
        .post('/requisitions', {
          jobTitle: 'Solo',
          departmentId: d.id,
          locationId: l.id,
          jobGradeId: g.id,
          costCenterId: c.id,
          hiringManagerId: outsider.user.id,
          salaryMin: 1,
          salaryMax: 100,
          targetStartDate: inDays(30),
        })
        .expect(201);
      await o.post(`/requisitions/${r.body.data.id}/submit`).expect(201);
      const done = await o.post(`/requisitions/${r.body.data.id}/decision`, { decision: 'APPROVE' }).expect(201);
      expect(done.body.data.status).toBe('APPROVED');
    });
  });

  describe('sending back, rejecting and revising', () => {
    it('returns it to draft with the budget released, then starts a fresh round', async () => {
      const before = (await budget()).reserved;
      const { id } = await create();
      await submit(id);
      await decide('hana', id, 'SEND_BACK', { comments: 'Add skills' }).expect(201);
      expect(await show(id)).toMatchObject({ status: 'DRAFT' });
      expect((await budget()).reserved).toBe(before);
      const again = await submit(id);
      expect(again.approvals.every((a: any) => a.status === 'PENDING')).toBe(true);
      expect(again.approvalHistory.length).toBeGreaterThan(0);
      await decide('hana', id, 'REJECT', { comments: 'No need' }).expect(201);
      expect(await show(id)).toMatchObject({ status: 'REJECTED', rejectionReason: 'No need' });
      expect((await budget()).reserved).toBe(before);
    });

    it('needs approval again when an approved requisition changes materially', async () => {
      const req = await approved();
      const mia = by('mia');
      await mia.put(`/requisitions/${req.id}`, { internalNotes: 'fine' }).expect(200);
      await mia.put(`/requisitions/${req.id}`, { salaryMax: 95000 }).expect(400);
      await mia.post(`/requisitions/${req.id}/revise`).expect(201);
      await by('ravi').put(`/jobs/${req.jobId}/post`).expect(400);
      await mia.put(`/requisitions/${req.id}`, { salaryMax: 95000 }).expect(200);
      await submit(req.id);
      await decide('hana', req.id, 'APPROVE').expect(201);
      const done = (await decide('dev', req.id, 'APPROVE').expect(201)).body.data;
      expect(done.jobId).toBe(req.jobId);
      expect((await admin().get(`/jobs/${req.jobId}`)).body.data.salaryMax).toBe(95000);
      await mia.post(`/requisitions/${req.id}/cancel`, { reason: 'test over' }).expect(201);
    });
  });

  describe('from approval to hired', () => {
    let req: any;
    let jobId: string;
    let start: any;
    const addCandidate = async (email: string) => {
      const c = await by('ravi')
        .post('/candidates', { email, firstName: 'Can', lastName: 'Didate' })
        .expect(201);
      const a = await by('ravi').post('/applications', { candidateId: (c.body.data ?? c.body).id, jobId }).expect(201);
      return (a.body.data ?? a.body).id;
    };

    it('publishes the job when posted', async () => {
      start = await budget();
      req = await approved({ headcount: 2 });
      jobId = req.jobId;
      await by('ravi').post(`/requisitions/${req.id}/post`).expect(201);
      expect(await show(req.id)).toMatchObject({ status: 'POSTED', job: { status: 'posted' } });
      await h.http().get(`/integrations/candidate/jobs/${jobId}/form`).expect(200);
    });

    it('stops taking applications while on hold', async () => {
      await by('ravi').post(`/requisitions/${req.id}/hold`, { reason: 'Freeze' }).expect(201);
      expect((await show(req.id)).job.status).toBe('closed');
      await by('ravi').put(`/jobs/${jobId}/post`).expect(400);
      await by('ravi').post(`/requisitions/${req.id}/resume`).expect(201);
      expect(await show(req.id)).toMatchObject({ status: 'POSTED', job: { status: 'posted' } });
    });

    it('spends budget per hire and closes when filled', async () => {
      const [one, two, three] = [
        await addCandidate('one@mail.test'),
        await addCandidate('two@mail.test'),
        await addCandidate('three@mail.test'),
      ];
      expect((await show(req.id)).status).toBe('ACTIVE_HIRING');
      const move = (id: string, status: string) => by('ravi').put(`/applications/${id}/status`, { status });

      await move(one, 'hired').expect(200);
      expect(await budget()).toMatchObject({ used: start.used + 90000, reserved: start.reserved + 90000 });
      await move(one, 'offer').expect(200);
      expect(await budget()).toMatchObject({ used: start.used, reserved: start.reserved + 180000 });
      await move(one, 'hired').expect(200);
      await move(two, 'hired').expect(200);
      expect(await show(req.id)).toMatchObject({ status: 'FILLED', headcountFilled: 2, job: { status: 'closed' } });
      expect(await budget()).toMatchObject({ used: start.used + 180000, reserved: start.reserved });
      await move(three, 'hired').expect(400);
    });

    it('releases what is left when cancelled', async () => {
      const before = await budget();
      const other = await approved({ headcount: 3 });
      await by('ravi').post(`/requisitions/${other.id}/post`).expect(201);
      await by('ravi').post(`/requisitions/${other.id}/fill`, { count: 1 }).expect(201);
      await by('mia').post(`/requisitions/${other.id}/cancel`, { reason: 'Changed plans' }).expect(201);
      expect(await show(other.id)).toMatchObject({ status: 'CANCELLED', job: { status: 'closed' } });
      expect(await budget()).toMatchObject({ used: before.used + 90000, reserved: before.reserved });
    });
  });

  describe('oversight', () => {
    it('reminds, then escalates late approvals once', async () => {
      const { id } = await create();
      await submit(id);
      const workflow = h.app.get(ApprovalWorkflowService);
      await h.db.query(
        `update approval_transactions set due_date = now() - interval '1 hour' where requisition_id = $1`,
        [id],
      );
      await workflow.checkDeadlines();
      await workflow.checkDeadlines();
      const log = (await admin().get(`/requisitions/${id}/audit`)).body.data;
      expect(log.filter((l: any) => l.action === 'ESCALATE')).toHaveLength(1);
      const queue = (await by('hana').get('/requisitions/approvals/queue')).body.data;
      expect(queue.find((q: any) => q.requisition.id === id).slaStatus).toBe('OVERDUE');
    });

    it('reports statistics', async () => {
      const stats = (await admin().get('/requisitions/stats').expect(200)).body.data;
      expect(stats.byStatus.FILLED).toBe(1);
      expect(stats.pendingApproval).toBe(1);
      expect(stats.overdueApprovals).toBe(1);
    });

    it('will not delete organisation data that is in use', async () => {
      await admin().delete(`/organization/departments/${org.department.id}`).expect(409);
      await admin().delete(`/organization/job-grades/${org.topGrade.id}`).expect(409);
      const spare = await admin().post('/organization/locations', { code: 'TMP', name: 'Spare' }).expect(201);
      await admin().delete(`/organization/locations/${spare.body.data.id}`).expect(200);
    });
  });
});
