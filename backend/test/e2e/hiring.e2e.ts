import { bearer, Harness, startHarness } from './harness';

/** Smallest valid one-page PDF holding one line of text. */
function pdf(text: string): string {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1').toString('base64');
}

const resume = {
  fileName: 'asha.pdf',
  contentBase64: pdf('Asha Rao asha@mail.test. 6 years of experience with React, TypeScript and Docker.'),
};
const answers = {
  firstName: 'Asha',
  lastName: 'Rao',
  email: 'asha@mail.test',
  yearsExperience: 6,
  workAuthorization: 'Yes',
};
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString();

describe('hiring loop', () => {
  let h: Harness;
  let acme: { token: string; user: any };
  let globex: { token: string; user: any };
  let asha: { token: string; candidate: any };
  let job: any;
  let slug: string;
  let application: any;

  const as = (token: string) => ({
    get: (url: string) => h.http().get(url).set(bearer(token)),
    post: (url: string, body: any = {}) => h.http().post(url).set(bearer(token)).send(body),
    put: (url: string, body: any = {}) => h.http().put(url).set(bearer(token)).send(body),
  });
  const postJob = async (title: string, token = acme.token) => {
    const created = await as(token)
      .post('/jobs', { title, skills: ['React', 'TypeScript'], experienceMinYears: 5 })
      .expect(201);
    const posted = await as(token).put(`/jobs/${created.body.data.id}/post`).expect(200);
    return posted.body.data;
  };
  const formOf = async (jobId: string) =>
    (await h.http().get(`/integrations/candidate/jobs/${jobId}/form`).expect(200)).body;

  beforeAll(async () => {
    h = await startHarness();
    acme = await h.registerCompany('Acme', 'owner@acme.test');
    globex = await h.registerCompany('Globex', 'owner@globex.test');
    asha = await h.registerCandidate(acme.user.tenantId, 'asha@mail.test');
    job = await postJob('Frontend Engineer');
    slug = (await formOf(job.id)).slug;
  }, 60000);

  afterAll(() => h?.close());

  describe('applying', () => {
    it('gives a posted job a working application form', async () => {
      const res = await h.http().get(`/integrations/forms/slug/${slug}`).expect(200);
      expect(res.body.job.title).toBe('Frontend Engineer');
      expect(res.body.fields.map((f: any) => f.id)).toContain('email');
    });

    it('names a missing required answer', async () => {
      const { lastName: _lastName, ...data } = answers;
      const res = await h.http().post('/integrations/forms/submit').send({ slug, data }).expect(400);
      expect(JSON.stringify(res.body.message)).toContain('Last name');
    });

    it('rejects a file that is not a resume', () =>
      h
        .http()
        .post('/integrations/forms/submit')
        .send({
          slug,
          data: answers,
          resume: { fileName: 'x.pdf', contentBase64: Buffer.from('<script>').toString('base64') },
        })
        .expect(400));

    it('turns a public submission into a candidate and an application', async () => {
      await h
        .http()
        .post('/integrations/forms/submit')
        .send({ slug, data: { ...answers, email: 'Asha@Mail.test' }, resume })
        .expect(201);
      const list = await as(acme.token).get(`/applications?jobId=${job.id}`).expect(200);
      expect(list.body.data).toHaveLength(1);
      application = list.body.data[0];
      expect(application).toMatchObject({
        status: 'applied',
        candidate: { firstName: 'Asha', email: 'asha@mail.test' },
        job: { title: 'Frontend Engineer' },
      });
    });

    it('scores the resume against the job', async () => {
      let data: any;
      for (let i = 0; i < 40 && !data?.matchScore; i++) {
        data = (await as(acme.token).get(`/applications/${application.id}`).expect(200)).body.data;
        if (!data.matchScore) await new Promise((r) => setTimeout(r, 100));
      }
      expect(Number(data.matchScore)).toBeGreaterThan(80);
      expect(data.candidate.skills).toEqual(expect.arrayContaining(['React', 'TypeScript']));
      expect(data.answers).toMatchObject({ workAuthorization: 'Yes' });
    });

    it('lets the recruiter, and nobody else, download the resume', async () => {
      const { body } = await as(acme.token).get(`/applications/${application.id}`);
      const url = body.data.candidate.resumes[0].fileUrl;
      const file = await as(acme.token).get(url).expect(200);
      expect(file.headers['content-type']).toContain('application/pdf');
      expect(file.headers['content-disposition']).toContain('asha.pdf');
      await as(globex.token).get(url).expect(404);
      await h.http().get(url).expect(401);
    });

    it('refuses a second application to the same job', () =>
      as(asha.token)
        .post('/integrations/candidate/apply', { jobId: job.id, formData: answers })
        .expect(409));

    it('accepts an application from the portal, as the signed-in candidate', async () => {
      const second = await postJob('Design Engineer');
      await as(asha.token)
        .post('/integrations/candidate/apply', {
          jobId: second.id,
          formData: { ...answers, email: 'someone-else@mail.test' },
        })
        .expect(201);
      const mine = await as(asha.token).get('/integrations/candidate/applications').expect(200);
      expect(mine.body.map((a: any) => a.job.title).sort()).toEqual([
        'Design Engineer',
        'Frontend Engineer',
      ]);
      expect(JSON.stringify(mine.body)).not.toMatch(/matchScore|aiAnalysis|reviewerNotes/);
    });

    it('stops taking applications once the job is closed', async () => {
      const closing = await postJob('Closing Soon');
      const form = await formOf(closing.id);
      await as(acme.token).put(`/jobs/${closing.id}/close`).expect(200);
      await h
        .http()
        .post('/integrations/forms/submit')
        .send({ slug: form.slug, data: { ...answers, email: 'late@mail.test' } })
        .expect(400);
    });

    it('keeps the shared link when the form is renamed', async () => {
      const form = await formOf(job.id);
      await h
        .http()
        .patch(`/integrations/forms/${form.id}`)
        .set(bearer(acme.token))
        .send({ title: 'Renamed form' })
        .expect(200);
      await h.http().get(`/integrations/forms/slug/${slug}`).expect(200);
    });

    it('tells the hiring team about a new application', async () => {
      const bell = await as(acme.token).get('/notifications').expect(200);
      expect(JSON.stringify(bell.body)).toContain('Asha Rao applied for Frontend Engineer');
      const feed = await as(acme.token).get('/activity-feed').expect(200);
      expect(JSON.stringify(feed.body)).toContain('application_created');
      const other = await as(globex.token).get('/notifications').expect(200);
      expect(JSON.stringify(other.body)).not.toContain('Asha');
    });
  });

  describe('stages', () => {
    it('moves an application and shows the candidate', async () => {
      await as(acme.token)
        .put(`/applications/${application.id}/status`, { status: 'screening' })
        .expect(200);
      const mine = await as(asha.token).get('/integrations/candidate/applications').expect(200);
      expect(mine.body.find((a: any) => a.id === application.id).status).toBe('screening');
    });

    it('rejects a stage that does not exist', () =>
      as(acme.token).put(`/applications/${application.id}/status`, { status: 'banana' }).expect(400));

    it('hides applications from other companies', async () => {
      await as(globex.token).get(`/applications/${application.id}`).expect(404);
      await as(globex.token)
        .put(`/applications/${application.id}/status`, { status: 'rejected' })
        .expect(404);
    });
  });

  describe('interviews', () => {
    let interview: any;

    it('schedules without inventing a meeting link, and moves the stage', async () => {
      const res = await as(acme.token)
        .post('/interviews', {
          applicationId: application.id,
          type: 'video',
          videoPlatform: 'zoom',
          scheduledAt: inDays(3),
          interviewerId: acme.user.id,
          notes: 'internal: probe on testing',
        })
        .expect(201);
      interview = res.body.data;
      expect(interview.meetingLink).toBeFalsy();
      expect(res.body.warning).toContain('Zoom');
      const app = await as(acme.token).get(`/applications/${application.id}`).expect(200);
      expect(app.body.data.status).toBe('interview');
      expect(app.body.data.interviews[0].interviewer.email).toBe('owner@acme.test');
      expect(JSON.stringify(app.body)).not.toContain('$2b$');
    });

    it('rejects a time in the past and an outside interviewer', async () => {
      const base = { applicationId: application.id, type: 'phone' };
      await as(acme.token).post('/interviews', { ...base, scheduledAt: inDays(-1) }).expect(400);
      await as(acme.token)
        .post('/interviews', { ...base, scheduledAt: inDays(2), interviewerId: globex.user.id })
        .expect(400);
    });

    it('shows the candidate their interview without internal notes', async () => {
      const res = await as(asha.token).get('/integrations/candidate/interviews').expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].interviewerName).toBe('Test Acme');
      expect(JSON.stringify(res.body)).not.toMatch(/internal|feedback|password/);
    });

    it('keeps a rescheduled interview in the upcoming list', async () => {
      await as(acme.token)
        .put(`/interviews/${interview.id}/reschedule`, { newTime: inDays(4) })
        .expect(200);
      const res = await as(acme.token).get('/interviews/upcoming').expect(200);
      expect(res.body.data.map((i: any) => i.id)).toEqual([interview.id]);
      expect((await as(globex.token).get('/interviews').expect(200)).body).toEqual([]);
    });

    it('answers 404 for an unknown interview', () =>
      as(globex.token).put(`/interviews/${interview.id}/status`, { status: 'cancelled' }).expect(404));
  });

  describe('messages', () => {
    let thread: any;

    it('refuses to mail an address outside the company records', () =>
      as(acme.token)
        .post('/messages', { to: 'stranger@mail.test', subject: 'Hi', content: 'Hello' })
        .expect(400));

    it('carries a conversation both ways', async () => {
      const sent = await as(acme.token)
        .post('/messages', { to: 'asha@mail.test', subject: 'Next step', content: 'Free Tuesday?' })
        .expect(201);
      thread = sent.body.data;

      const inbox = await as(asha.token).get('/integrations/candidate/messages').expect(200);
      expect(inbox.body.data[0]).toMatchObject({ id: thread.id, content: 'Free Tuesday?' });

      await as(asha.token)
        .post(`/integrations/candidate/messages/${thread.id}/reply`, { content: 'Yes!' })
        .expect(201);

      const mine = await as(acme.token).get('/messages').expect(200);
      expect(mine.body.data[0].replies.map((r: any) => r.content)).toEqual(['Yes!']);
      expect((await as(acme.token).get('/messages/unread-count').expect(200)).body.count).toBe(1);
      await as(acme.token).put(`/messages/${thread.id}/read`).expect(200);
      expect((await as(acme.token).get('/messages/unread-count').expect(200)).body.count).toBe(0);
    });

    it('sends a second recruiter reply to the candidate, not back to the recruiter', async () => {
      const res = await as(acme.token)
        .post(`/messages/${thread.id}/reply`, { content: '10am then' })
        .expect(201);
      expect(res.body.data.recipientEmail).toBe('asha@mail.test');
    });

    it('keeps a thread private to the people in it', () =>
      as(globex.token).get(`/messages/${thread.id}`).expect(404));
  });

  describe('offer', () => {
    it('sends an offer the candidate can accept', async () => {
      await as(acme.token)
        .post(`/applications/${application.id}/offer`, {
          compensation: 'USD 120,000',
          startDate: inDays(30),
          responseDeadline: inDays(7),
        })
        .expect(201);
      const mine = await as(asha.token).get('/integrations/candidate/applications').expect(200);
      expect(mine.body.find((a: any) => a.id === application.id)).toMatchObject({
        status: 'offer',
        offer: { compensation: 'USD 120,000' },
      });
      await as(asha.token)
        .post(`/integrations/candidate/applications/${application.id}/offer-response`, {
          accept: true,
        })
        .expect(200);
      const app = await as(acme.token).get(`/applications/${application.id}`).expect(200);
      expect(app.body.data).toMatchObject({ status: 'hired', offer: { response: 'accepted' } });
    });

    it('lets a candidate withdraw, and then freezes the application', async () => {
      const mine = await as(asha.token).get('/integrations/candidate/applications').expect(200);
      const open = mine.body.find((a: any) => a.job.title === 'Design Engineer');
      await as(asha.token)
        .post(`/integrations/candidate/applications/${open.id}/withdraw`)
        .expect(200);
      await as(acme.token)
        .put(`/applications/${open.id}/status`, { status: 'screening' })
        .expect(400);
    });
  });

  describe('candidates', () => {
    it('finds people by skill', async () => {
      const res = await as(acme.token).post('/candidates/search', { skills: ['react'] }).expect(201);
      expect(res.body.data.map((c: any) => c.email)).toEqual(['asha@mail.test']);
    });

    it('adds a candidate from a resume file and refuses the same person twice', async () => {
      const file = {
        fileName: 'lee.pdf',
        contentBase64: pdf('Lee Park lee@mail.test. 3 years of experience with Python and Docker.'),
      };
      const res = await as(acme.token).post('/candidates/from-resume', { resume: file }).expect(201);
      expect(res.body.data).toMatchObject({ email: 'lee@mail.test' });
      await as(acme.token).post('/candidates/from-resume', { resume: file }).expect(409);
    });

    it('deletes a candidate together with their applications', async () => {
      const id = application.candidateId;
      const res = await as(acme.token).post('/candidates/bulk/delete', { candidateIds: [id] });
      expect(res.body.data).toEqual({ deleted: 1, failed: 0 });
      await as(acme.token).get(`/candidates/${id}`).expect(404);
    });
  });
});
