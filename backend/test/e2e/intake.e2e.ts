import { readFileSync } from 'fs';
import { join } from 'path';
import { simpleParser } from 'mailparser';
import { createTransport } from 'nodemailer';
import { WorkeraEmailService } from '../../src/email/workera-email.service';
import { JobBoardSettingsService } from '../../src/job-boards/settings.service';
import { MailboxService } from '../../src/job-boards/mailbox.service';
import { bearer, Harness, startHarness } from './harness';

const BOX = 'hiring@acme.test';
const file = (fileName: string, content: string | Buffer) => ({ fileName, contentBase64: Buffer.from(content).toString('base64') });

/** What comes in from outside: answers by email, folders of resumes, and scans. */
describe('intake', () => {
  let h: Harness;
  let owner: { token: string; user: any };
  let cora: { token: string; candidate: any };
  let sent: any[] = [];
  const call = (method: 'get' | 'post' | 'put', url: string, body?: any, token = owner.token) => h.http()[method](url).set(bearer(token)).send(body);
  const inbox = async (token = owner.token) => (await call('get', '/messages', undefined, token).expect(200)).body.data;

  let number = 0;
  /** Goes the whole way from the raw email. */
  const arrive = async (headers: Record<string, string>, text: string, id = `<${++number}@mail.test>`) => {
    const raw = Object.entries({ To: BOX, 'Message-ID': id, ...headers }).map(([k, v]) => `${k}: ${v}`).join('\r\n');
    const mail = await simpleParser(`${raw}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}`);
    await h.app.get(MailboxService).take(owner.user.tenantId, mail, [], id, BOX);
  };
  const write = async (subject = 'One question') => {
    sent = [];
    const { body } = await call('post', '/messages', { to: 'cora@mail.test', subject, content: 'Can you start in March?' }).expect(201);
    return { id: body.data.id as string, mail: sent[0] };
  };

  beforeAll(async () => {
    h = await startHarness();
    owner = await h.registerCompany('Acme', 'owner@acme.test');
    cora = await h.registerCandidate(owner.user.tenantId, 'cora@mail.test');
    await call('post', '/candidates', { email: 'cora@mail.test', firstName: 'Cora', lastName: 'Cole' }).expect(201);
    jest.spyOn(h.app.get(WorkeraEmailService), 'sendEmail').mockImplementation(async (mail: any) => {
      sent.push(mail);
      return { success: true };
    });
  }, 60000);
  afterAll(() => h?.close());

  describe('answers by email', () => {
    it('go to the person who wrote while no mailbox is connected', async () => {
      const { mail } = await write('Before');
      expect(mail.replyTo).toBe('owner@acme.test');
      expect(mail.reference).toBeUndefined();
      await h.app.get(JobBoardSettingsService).change(owner.user.tenantId, (s) => {
        s.mailbox = { on: true, host: 'x', user: BOX, password: 'x' };
      });
    });

    it('join their conversation once, without the quoted email', async () => {
      const { id, mail } = await write();
      expect(mail).toMatchObject({ replyTo: BOX, reference: `workera.t.${id}` });
      expect(mail.html).toContain('Please write your answer above this line');
      sent = [];
      const answer = () =>
        arrive(
          { From: 'Cora Cole <Cora@Mail.test>', Subject: 'Re: New message from Owner, Acme', References: `<${mail.reference}.0@workera>` },
          'Yes, from the 1st.\r\n\r\nOn Tue, 29 Dec 2026 Workera <no@acme.test> wrote:\r\n> Can you start in March?',
          '<same@mail.test>',
        );
      await answer();
      await answer();
      const [thread] = await inbox();
      expect(thread).toMatchObject({ id, unread: true });
      expect(thread.replies.map((r: any) => [r.senderEmail, r.content])).toEqual([['cora@mail.test', 'Yes, from the 1st.']]);
      expect(JSON.stringify(thread)).not.toContain('emailId');
      expect(sent.map((m) => [m.to, m.reference])).toEqual([['owner@acme.test', `workera.t.${id}`]]);

      // The teammate may answer by email too.
      await arrive({ From: 'owner@acme.test', Subject: 'Re: x', 'In-Reply-To': `<workera.t.${id}.17.ab@acme.test>` }, 'Great, see you then.');
      const theirs = (await call('get', '/integrations/candidate/messages', undefined, cora.token).expect(200)).body.data[0];
      expect(theirs.replies.at(-1)).toMatchObject({ senderEmail: 'owner@acme.test', content: 'Great, see you then.' });
    });

    it('to other emails start one conversation with the teammate', async () => {
      const to = { From: 'cora@mail.test', References: `<workera.u.${owner.user.id}.17.ab@acme.test>` };
      await arrive({ ...to, Subject: 'Re: Interview: Engineer at Acme' }, 'Can we do Friday?');
      await arrive({ ...to, Subject: 'AW: Re: Interview: Engineer at Acme' }, 'Or Monday.');
      const threads = (await inbox()).filter((m: any) => m.subject === 'Interview: Engineer at Acme');
      expect(threads).toHaveLength(1);
      expect(threads[0]).toMatchObject({ senderName: 'Cora Cole', content: 'Can we do Friday?' });
      expect(threads[0].replies.map((r: any) => r.content)).toEqual(['Or Monday.']);
    });

    it('are read when they are HTML with an attachment', async () => {
      const { id } = await write('Papers');
      const raw = await createTransport({ streamTransport: true, buffer: true }).sendMail({
        from: 'cora@mail.test',
        to: BOX,
        subject: 'Re: Papers',
        references: `<workera.t.${id}.0@workera>`,
        html: '<div>Here is my certificate.</div><div>On Tue, Dec 29, 2026 at 7:30 PM Workera &lt;<a href="mailto:x@y.test">x@y.test</a>&gt; wrote:</div><blockquote><html><head><title>t</title></head><body><p>Hi</p></body></html></blockquote>',
        attachments: [{ filename: 'certificate.pdf', content: 'x' }],
      });
      await h.app.get(MailboxService).take(owner.user.tenantId, await simpleParser(raw.message as Buffer), [], 'html', BOX);
      const [answer] = (await inbox()).find((m: any) => m.id === id).replies;
      expect(answer.content).toBe(`Here is my certificate.\n\n[Attached: certificate.pdf. Open the email in ${BOX} to see it.]`);
    });

    it('do not hold up the mailbox when one cannot be read', async () => {
      const service: any = h.app.get(MailboxService);
      const emails = [1, 2, 3].map((n) => ({ uid: n, source: Buffer.from(`Subject: ${n}\r\n\r\nx`) }));
      const open = jest.spyOn(service, 'open').mockImplementation(async (_: any, work: any) =>
        work({
          mailbox: { uidNext: 4, uidValidity: 7n },
          search: async ({ uid }: any) => emails.map((e) => e.uid).filter((u) => u >= parseInt(uid)),
          fetchOne: async (uid: string, { size }: any) => (size ? { size: 9 } : emails[Number(uid) - 1]),
        }),
      );
      const seen: string[] = [];
      const take = jest.spyOn(service, 'take').mockImplementation(async (_: any, mail: any) => {
        seen.push(mail.subject);
        if (mail.subject === '2') throw new Error('broken');
      });
      const { tenantId } = owner.user;
      await h.app.get(JobBoardSettingsService).setMailbox(tenantId, { validity: '7', lastUid: 0 });
      for (let i = 0; i < 4; i++) await service.check(tenantId);
      expect(seen).toEqual(['1', '2', '2', '2', '3']);
      open.mockRestore();
      take.mockRestore();
    });

    it('from unknown addresses are only announced; automatic ones and strangers are ignored', async () => {
      const { id } = await write('Strict');
      const about = { Subject: 'Re: x', References: `<workera.t.${id}.0@workera>` };
      await arrive({ ...about, From: 'cora.private@mail.test' }, 'It is me, from home.');
      await arrive({ ...about, From: 'cora@mail.test', 'Auto-Submitted': 'auto-replied' }, 'I am on holiday.');
      await arrive({ ...about, From: 'cora@mail.test', 'X-Mailer': 'Workera/1.0' }, 'Our own email.');
      await arrive({ From: 'cora@mail.test', Subject: 'Re: Strict' }, 'No reference.');
      await arrive({ From: 'cora@mail.test', Subject: 'x', References: '<workera.t.00000000-0000-4000-8000-000000000000.0@workera>' }, 'Lost.');
      expect((await inbox()).find((m: any) => m.id === id).replies).toEqual([]);
      const { body } = await call('get', '/notifications').expect(200);
      expect(JSON.stringify(body)).toContain('Answer from an unknown address: cora.private@mail.test');
      expect(JSON.stringify(body)).not.toContain('holiday');
    });

    it('never reach another company', async () => {
      const { id } = await write('Ours');
      const other = await h.registerCompany('Globex', 'owner@globex.test');
      const mail = await simpleParser(`From: cora@mail.test\r\nMessage-ID: <z@z>\r\nReferences: <workera.t.${id}.0@workera>\r\n\r\nHello`);
      await h.app.get(MailboxService).take(other.user.tenantId, mail, [], 'z', BOX);
      expect((await inbox()).find((m: any) => m.id === id).replies).toEqual([]);
      expect(await inbox(other.token)).toEqual([]);
    });
  });

  it('adds each person in a folder once, and to the job', async () => {
    const job = (await call('post', '/jobs', { title: 'Welder', description: 'x' }).expect(201)).body.data;
    const resume = (name: string, email: string) => file(`${name}.txt`, `${name} Smith\n${email}\n\nSkills\nWelding`);
    const add = (r: object, jobId?: string) => call('post', '/candidates/from-resume/many', { resume: r, jobId });
    const twice = await Promise.all([add(resume('Nora', 'nora@mail.test'), job.id), add(resume('Nora', 'nora@mail.test'), job.id)]);
    expect(twice.map((r) => r.status)).toEqual([201, 201]);
    expect(twice.map((r) => r.body.data.isNew).sort()).toEqual([false, true]);
    expect((await add(resume('Cora', 'cora@mail.test'), job.id).expect(201)).body.data).toMatchObject({ isNew: false, onJob: true });
    expect((await add(resume('Cora', 'cora@mail.test'), job.id).expect(201)).body.data).toMatchObject({ isNew: false, onJob: false });
    await add(file('x.txt', 'no address in here')).expect(400);
    expect((await call('get', `/applications?jobId=${job.id}`).expect(200)).body.data).toHaveLength(2);
  });

  it('reads a scanned resume', async () => {
    const scan = file('scan.pdf', readFileSync(join(__dirname, '../fixtures/scan.pdf')));
    const { body } = await h.http().post('/integrations/candidate/resume/parse').send({ resume: scan }).expect(200);
    expect(body.readable).toBe(true);
    expect(body.personalInfo).toMatchObject({ firstName: 'Marta', lastName: 'Kowalska', email: 'marta.kowalska@example.com' });
    expect(body.experience[0]).toMatchObject({ position: 'Payroll Accountant', company: 'Baltic Foods', startDate: '2020-03' });
    const added = await call('post', '/candidates/from-resume', { resume: scan }).expect(201);
    expect(added.body.data.email).toBe('marta.kowalska@example.com');
  }, 30000);
});
