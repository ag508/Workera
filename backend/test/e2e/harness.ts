import { Test } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import * as request from 'supertest';
import { Client } from 'pg';

// The tests wipe their database, so they never fall back to the server the app itself uses.
if (!process.env.E2E_DB_PORT) {
  throw new Error('Set E2E_DB_PORT to the port of a disposable PostgreSQL server');
}
// One database per Jest worker, so spec files can run side by side.
const dbName = `${process.env.E2E_DB_NAME || 'workera_e2e'}_${process.env.JEST_WORKER_ID || 1}`;
if (!/e2e|test/.test(dbName)) {
  throw new Error(`Refusing to run: "${dbName}" does not look like a test database`);
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  AUTO_SEED: 'false',
  DB_TYPE: 'postgres',
  DB_HOST: process.env.E2E_DB_HOST || '127.0.0.1',
  DB_PORT: process.env.E2E_DB_PORT,
  DB_USERNAME: process.env.E2E_DB_USERNAME || 'postgres',
  DB_PASSWORD: process.env.E2E_DB_PASSWORD || 'postgres',
  DB_NAME: dbName,
  JWT_SECRET: 'e2e-only-secret',
  RATE_LIMIT_DISABLED: 'true',
  // Never send real mail, call a paid model or use real accounts from a test run,
  // whatever backend/.env holds.
  CLOUDFLARE_ACCOUNT_ID: '',
  CLOUDFLARE_API_TOKEN: '',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  GOOGLE_INDEXING_KEY_FILE: '',
  ZOOM_ACCOUNT_ID: '',
  ZOOM_CLIENT_ID: '',
  ZOOM_CLIENT_SECRET: '',
  RESEND_API_KEY: '',
  SMTP_HOST: '',
  NVIDIA_NIM_API_KEY: '',
});

// Imported after the environment is set: modules read it while loading.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { AppModule } = require('../../src/app.module');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { configureApp } = require('../../src/app.setup');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { WorkeraEmailService } = require('../../src/email/workera-email.service');

export interface Harness {
  app: NestExpressApplication;
  db: DataSource;
  otpFor(email: string): string;
  /** What an invited person has to send to choose a password. */
  invitationFor(email: string): { email: string; token: string };
  http(): ReturnType<typeof request>;
  registerCompany(name: string, email: string): Promise<{ token: string; user: any }>;
  registerCandidate(tenantId: string, email: string): Promise<{ token: string; candidate: any }>;
  close(): Promise<void>;
}

export const PASSWORD = 'Passw0rd!';
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function ensureDatabase() {
  const client = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: 'postgres',
  });
  await client.connect();
  const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [dbName]);
  if (!rowCount) await client.query(`create database "${dbName}"`);
  // As on many computers, the database's own time zone is not the one the app runs in.
  await client.query(`alter database "${dbName}" set timezone to 'Asia/Calcutta'`);
  await client.end();
}

export async function startHarness(): Promise<Harness> {
  await ensureDatabase();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app);

  const codes = new Map<string, string>();
  jest
    .spyOn(app.get(WorkeraEmailService) as any, 'sendOTP')
    .mockImplementation(async (...args: any[]) => {
      codes.set(String(args[0]).toLowerCase(), args[2]);
      return { success: true };
    });

  const invitations = new Map<string, string>();
  jest
    .spyOn(app.get(WorkeraEmailService) as any, 'sendInvitation')
    .mockImplementation(async (...args: any[]) => {
      invitations.set(String(args[0]).toLowerCase(), args[1].inviteUrl.split('#')[1]);
      return { success: true };
    });

  await app.init();
  const db = app.get(DataSource);
  await db.synchronize(true);

  const http = () => request(app.getHttpServer());
  const invitationFor = (email: string) =>
    Object.fromEntries(new URLSearchParams(invitations.get(email.toLowerCase()))) as { email: string; token: string };
  const otpFor = (email: string) => codes.get(email.toLowerCase());

  return {
    app,
    db,
    http,
    otpFor,
    invitationFor,
    async registerCompany(name, email) {
      await http()
        .post('/users/otp/request-register')
        .send({ email, firstName: 'Test' })
        .expect(200);
      const res = await http()
        .post('/users/otp/verify-register')
        .send({
          email,
          password: PASSWORD,
          firstName: 'Test',
          lastName: name,
          companyName: name,
          otpCode: otpFor(email),
        })
        .expect(201);
      return { token: res.body.accessToken, user: res.body.user };
    },
    async registerCandidate(tenantId, email) {
      await http()
        .post('/integrations/candidate/otp/request-register')
        .send({ email, firstName: 'Cand', tenantId })
        .expect(200);
      const res = await http()
        .post('/integrations/candidate/otp/verify-register')
        .send({
          email,
          password: PASSWORD,
          firstName: 'Cand',
          lastName: 'Idate',
          tenantId,
          otpCode: otpFor(email),
        })
        .expect(201);
      return { token: res.body.accessToken, candidate: res.body.candidate };
    },
    close: () => app.close(),
  };
}
