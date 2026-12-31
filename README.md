# Workeon

<img src="frontend/app/icon.svg" alt="Workeon" width="120"/>

Hiring software for several companies on one installation. Each company has its own team, jobs, candidates and careers page, and sees nothing of the others.

## What it does

| For the hiring team | For candidates |
|---|---|
| Requisitions with approvals, headcount and budget | Careers page per company, no account needed to apply |
| Jobs with their own application form | Details filled in from the resume |
| Applicants by stage, match score, notes, offers | Follow applications, answer offers, withdraw |
| Interviews, feedback, calendar and meeting links | See interviews, read and answer messages |
| Inbox, email campaigns, search by need | Saved and recommended jobs |
| Analytics, audit log, privacy export and deletion | Download or delete their own data |

The main path: **requisition → approval → job → application → screening → interview → offer → hired**. A hire counts against the requisition and its budget.

## Run it locally

You need Node.js 20.9 or newer and PostgreSQL 14 or newer.

1. Install, and create the settings file.

   ```bash
   npm install
   cp backend/.env.example backend/.env
   ```

2. Create the database. This asks for your PostgreSQL password, creates the database named in `DB_NAME`, and saves the password in `backend/.env`.

   ```bash
   npm run setup:db
   ```

   In development the server adjusts tables to the code. If you have a database from an older version, choose another `DB_NAME` first.

3. Start both parts, each in its own terminal.

   ```bash
   npm run dev:backend     # http://localhost:3001
   npm run dev:frontend    # http://localhost:3000
   ```

The first start creates a demo company:

| | Address | Sign in |
|---|---|---|
| Hiring team | http://localhost:3000/login | `admin@workeon.example` / `admin123` |
| Candidate | http://localhost:3000/portal/login?company=demo | `demo@workeon.example` / `demo123` |
| Careers page | http://localhost:3000/careers/demo | |

A demo company created before the product was renamed keeps its old logins, `admin@workera.ai` and `demo@workera.ai`.

You can also register your own company at `/register`. Without an email provider nothing is sent; in development the one-time codes appear in the backend terminal as `[dev] Code for ...`.

## Settings

All backend settings are described in [backend/.env.example](backend/.env.example). Everything except the database is optional:

| Without | What happens |
|---|---|
| Email provider (Resend or SMTP) | No email is sent, and campaigns refuse to send. `npm run preview:emails` shows every email; with an address (`-- me@example.com`) it also sends them there |
| AI key (`NVIDIA_NIM_API_KEY`) | Resumes are read by rules, matching compares skills, job descriptions start from a template |
| Google or Zoom | Meeting links are entered by hand |

To connect AI, create a key at https://build.nvidia.com/thinkingmachines/inkling-2-mini, set `NVIDIA_NIM_API_KEY` in `backend/.env`, restart the backend and run `npm run check:ai`. NVIDIA's free trial does not allow personal data, so use made-up resumes with it.

[docs/FEATURES.md](docs/FEATURES.md) lists every feature, what was tested and the known faults.

The frontend needs `NEXT_PUBLIC_API_URL` if the backend is not on `http://localhost:3001`. It is built into the pages, so set it before `npm run build`.

## Tests

```bash
cd backend
npm test              # unit tests
npm run test:e2e      # the API against a real database; E2E_DB_PORT must name a disposable PostgreSQL server

cd ../frontend
npm run typecheck
npm run lint
npm run test:ui       # the main journeys in Chrome; both servers must be running
```

`playwright.config.ts` explains what the browser tests need. They create their own companies.

## How it is built

```
backend/    NestJS, TypeORM, PostgreSQL     see backend/README.md
frontend/   Next.js, Tailwind, TanStack Query     see frontend/README.md
docs/       problem list, deployment, original requirements
```

- [docs/AUDIT.md](docs/AUDIT.md): what was broken, and what is still open
- [docs/DEPLOY.md](docs/DEPLOY.md): website on AWS Amplify, backend in Docker on your own server, updated by a GitHub release
- [docs/DEPLOY_GCP.md](docs/DEPLOY_GCP.md): Google Cloud

## Job boards

Set up under **Settings > Job boards**, chosen per job when publishing. Applications from all of them land in the same applicant list, which can be filtered by source and sorted by match.

| How | Boards | What the company does once |
|---|---|---|
| Read from the careers page | Google for Jobs | Confirm the website in Search Console |
| Board reads a job list | Adzuna, Jooble, Talent.com, Careerjet | Register the list's address |
| Board reads a job list, after approval | LinkedIn, Indeed, ZipRecruiter | Apply as a partner |
| Posted by hand | Naukri, foundit, Shine | Send their application emails to the connected mailbox |

Posting to a Telegram channel is built but switched off, and appears nowhere. To offer it to a customer, add their company to `TELEGRAM_FOR` in `backend/.env` and restart the backend.

Boards can only reach an installation on the internet; set `FRONTEND_URL` and `PUBLIC_API_URL` to its public addresses. A connected mailbox (IMAP, port 993) is read every five minutes. It also becomes the answer address of emails to candidates, so that their answers appear in the inbox. Emails with a resume that come from a known board, or name an open job in the subject or text, become applications; unclear ones wait above the applicant list.

## License

Proprietary. Powered by Kauzway.
