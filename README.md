# Workera

<img src="frontend/public/images/brand/Workera_Full_Icon.png" alt="Workera" width="160"/>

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
| Hiring team | http://localhost:3000/login | `admin@workera.ai` / `admin123` |
| Candidate | http://localhost:3000/portal/login?company=demo | `demo@workera.ai` / `demo123` |
| Careers page | http://localhost:3000/careers/demo | |

You can also register your own company at `/register`. Without an email provider nothing is sent; in development the one-time codes appear in the backend terminal as `[dev] Code for ...`.

## Settings

All backend settings are described in [backend/.env.example](backend/.env.example). Everything except the database is optional:

| Without | What happens |
|---|---|
| Email provider (Resend or SMTP) | No email is sent, and campaigns refuse to send |
| AI key (`NVIDIA_NIM_API_KEY`) | Resumes are read by rules, matching compares skills, job descriptions start from a template |
| Google or Zoom | Meeting links are entered by hand |

The frontend needs `NEXT_PUBLIC_API_URL` if the backend is not on `http://localhost:3001`. It is built into the pages, so set it before `npm run build`.

## Tests

```bash
cd backend
npm test              # unit tests
npm run test:e2e      # the API against a real database; set E2E_DB_PORT if PostgreSQL is not on 5432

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
- [docs/DEPLOY_GCP.md](docs/DEPLOY_GCP.md): Google Cloud

## Job boards

Workera does not post to LinkedIn, Indeed, Naukri or Workday. They open those interfaces only to approved partners; early code for them is parked in [backend/partner-integrations](backend/partner-integrations/README.md). Instead, each job has tracked links that show in analytics where applicants came from, and each company has an XML feed of its open jobs.

## License

Proprietary. Powered by Kauzway.
