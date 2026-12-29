# Workera: problem list

Audited 2026-12-28 at commit `6d27f68`. Every frontend call was traced to its backend route, then the main journeys were run against a throwaway Postgres database.

**[RUN]** = reproduced against the running app. Everything else was found by reading the code.

> **Status, 2026-12-28:** this is the list as found, before the rebuild. Everything in it has been fixed, replaced or removed, except what is under [Still open](#still-open).

Severity: **P0** the flow cannot complete, or data is exposed. **P1** wrong or fake behaviour. **P2** polish.

## Summary

Both apps compile and build, which hides the real state: most writes fail, and the UI covers failures with mock data and success messages. Seven root causes explain most of the list.

| # | Root cause | Effect |
|---|---|---|
| R1 | Global `ValidationPipe({whitelist: true})`, but no DTO in the backend has a class-validator decorator | Every class-DTO body arrives empty **[RUN]** |
| R2 | Token strategy returns `userId`; `users.controller.ts` reads `sub`. TypeORM ignores `undefined` filters | Profile and onboarding act on another user **[RUN]** |
| R3 | `tenantId` is taken from query/body, with a hardcoded demo tenant as fallback | Any login reads any company's data **[RUN]** |
| R4 | No role or user-type checks; candidate tokens pass the recruiter guard | Candidates can call recruiter APIs **[RUN]** |
| R5 | Many pages use raw `fetch` with no Authorization header | 401s shown as empty or fake data |
| R6 | `lib/services/*` and many pages catch errors and return mock data | Failed saves look successful |
| R7 | Frontend and backend disagree on enum case, field names and IDs | Hidden buttons, zero counts, blank text |

## 1. Accounts, tenants and security

- **P0** Creating a company is impossible. Registration joins everyone to one hardcoded tenant, and returns 500 on an unseeded database **[RUN]**.
- **P0** `POST /users/register` is public, needs no OTP and accepts `role: "admin"` with any tenant **[RUN]**.
- **P0** `/users/me` returns a different user; saving onboarding overwrote the demo admin's name **[RUN]**.
- **P0** One tenant's token reads another tenant's candidates by changing the query **[RUN]**.
- **P0** Public `GET /interviews` returns interviewer password hashes without a login **[RUN]**. Tenant settings, which hold OAuth tokens, are in the same response.
- **P0** `GET /integrations/settings` returns stored third-party secrets in plaintext, to any token including a candidate's (route access **[RUN]**).
- **P0** Candidate routes trust `candidateId` from the request, and reset tokens are returned by the profile route: account takeover.
- **P0** Three incompatible role lists exist. The token carries `role`, the guard reads `roles`, and the guard is never applied.
- **P0** Recruiter "forgot password" has backend routes but no page or link.
- **P0** No way to invite teammates, manage roles, deactivate a user or change a password.
- **P1** Rate limit of 3 requests per second: the 4th quick call gets 429 **[RUN]**, and the dashboard fires more than that.
- **P1** Public: all of `/analytics`, `/ai`, `GET /jobs` (including drafts), `/activity-feed`, and notification read/mark-read.
- **P1** `/seed`, `/seed/reseed` and `DELETE /seed` are open to any login. The delete currently errors; repairing it without a guard would let anyone wipe the database.
- **P1** OTP codes use `Math.random`, are stored in plaintext and logged in every environment, with unlimited re-requests.
- **P1** `isActive` is never checked at login. Email case is handled inconsistently, and there is no unique email constraint.
- **P1** No token refresh and no central 401 handling after 8 hours.
- **P1** Settings: a failed save shows green "Saved locally". Billing is fake (Visa 4242). Notification toggles are never read.
- **P1** Audit log is never written. GDPR anonymise misses several tables and has no UI.
- **P1** Book-a-demo discards the lead and promises an email.
- **P1** Production has no schema: auto-sync is off and there are no migrations.

## 2. Jobs

- **P0** Create job returns 500 **[RUN]**, while the UI reports success with an invented ID.
- **P0** Edit reports success and changes nothing.
- **P0** Drafts and duplicates can never be published. There is no close or reopen.
- **P1** The wizard drops location, work model, employment type, salary, department, form fields, headcount, schedule and expiry.
- **P1** Publishing to channels only stores the names. "Connected" badges are hardcoded.
- **P1** Jobs list: Active is always 0, applicants always 0, views come from a formula, "Posted 3 days ago" is fixed.
- **P1** Deleting a job that has applications fails; the job returns on refresh.
- **P1** `/dashboard/post-job` is a simulation.

## 3. Candidates, applicants and AI

- **P0** Create candidate returns 500 **[RUN]**. There is no add form, CSV import or recruiter resume upload.
- **P0** Applicants cannot be moved, shortlisted or rejected. The route returns 404 **[RUN]** and no page calls it.
- **P0** Applicant list, shortlist and search send no token, so they show errors, nothing, or invented people.
- **P0** PDF parsing cannot work: the installed `pdf-parse` v2 is not a function **[RUN]**. Error text is parsed as the resume.
- **P0** Uploads over roughly 75 KB are rejected with 413 **[RUN]**.
- **P1** AI job descriptions are written for a job called "undefined" **[RUN]**.
- **P1** Shortlist lists every candidate and scores them by list position. "View Resume" always shows the same mock resume.
- **P1** Semantic search is not connected to the UI, nothing is indexed automatically, and results ignore tenant.
- **P1** The skills filter uses an array operator on a text column and will fail on Postgres.
- **P1** Without an AI key, resume parsing invents work history and analysis always returns 85%.
- **P1** The docs say `GOOGLE_AI_API_KEY`; the code reads `NVIDIA_NIM_API_KEY`, which is documented nowhere.
- **P1** `/dashboard/candidates/:id` is linked from two pages and does not exist.

## 4. Candidate portal and application forms

- **P0** Portal apply returns 500 for everyone **[RUN]**: it stores a portal-user ID where a candidate ID is required.
- **P0** The portal then shows "Application Submitted!" and deletes the draft.
- **P0** Shared form links are broken: `params` is a Promise in Next 16 **[RUN]**. Form edit and form analytics use the same pattern.
- **P0** Recruiter form pages send no token, so the list is empty and create fails.
- **P0** Forms cannot be linked to a job, so submissions never become applicants. No page lists submissions.
- **P0** Resume files are not stored anywhere.
- **P0** When parsing fails, the applicant's details become "John Doe, Stanford, 92% match".
- **P0** Forgot-password and job browsing redirect logged-out visitors to login. Emailed reset and verify links have no pages.
- **P0** My Applications shows five fake applications. Withdraw calls a recruiter route with an invalid status.
- **P0** Profile shows John Doe, and Save says "Saved!" without saving.
- **P1** Candidates see interviews belonging to other people.
- **P1** With no job requirements set, match score is 100% for nearly everyone.
- **P1** Applicants who enter 0 years of experience are rejected as incomplete.
- **P1** Renaming a form changes its link and breaks shared URLs.
- **P1** Anonymous resubmits create duplicate applications.

## 5. Interviews, messages, notifications and campaigns

- **P0** Scheduling returns 500 **[RUN]**. The UI also sends a candidate ID as the application ID.
- **P0** Confirm, cancel, remind and feedback buttons never appear on real data (enum case).
- **P0** Feedback discards what was typed. There is no reschedule UI.
- **P0** Sending a message returns 500 **[RUN]**. Candidates have no page to read or answer one.
- **P0** Creating a campaign returns 500 **[RUN]**. Campaigns have no UI, and scheduled ones never send.
- **P1** `NotificationsService` never sends email and reports success. Campaign "sent" counts are invented.
- **P1** Meeting links are made up. "Added to calendar" and "Candidate notified" are untrue.
- **P1** Only messages create in-app notifications; they go to the wrong people and show blank text.
- **P1** The activity feed contains seed data only.
- **P1** Realtime has no client, and the socket trusts whatever tenant it is told.
- **P2** Inbox and Messages are two versions of one feature. The badge is fixed at 5.

## 6. Requisitions, approvals and budget

- **P0** Steps 3 to 7 of the form are placeholders; Save and Submit have no handler.
- **P0** Creation needs a job grade, department, location and cost center. None exist after seeding **[RUN]**, and nothing can create them.
- **P0** A valid create would still fail on missing hiring-team fields.
- **P0** Submit queries columns that do not exist, and leaks reserved budget on each failure.
- **P0** Approvers are invented IDs (`hrbp-001`) in a UUID column.
- **P0** The approver queue returns 500 **[RUN]**; its page is hardcoded 2024 data with dead buttons.
- **P0** The approve route receives an empty decision, which counts as a rejection.
- **P0** Final approval writes a decimal salary into an integer column, so no job is created.
- **P1** Updating a draft with `status: "APPROVED"` skips approval.
- **P1** "Create Job" from a requisition always loads "Senior Software Engineer".
- **P1** The budget page is hardcoded, and budget is never marked as spent.
- **P1** The requisition detail page is linked from four places and does not exist.

## 7. Dashboard and analytics

- **P1** Everyone is greeted "Good morning, Sarah!".
- **P1** Pipeline page is always fake. Analytics is mostly hardcoded, although nine unused real endpoints exist.
- **P1** Date pickers do not filter. Rates can exceed 100%.
- **P1** Offer acceptance counts every rejection as a declined offer; time-to-hire moves whenever a record is edited.
- **P2** Search shortcut, several "View all" links and filter buttons do nothing. No mobile navigation.
- **P2** Dead links: `/portal`, `/cookies`, and 18 `#` links on the landing page.

## 8. External integrations

Publishing a job posts nothing to any outside board.

| Integration | State | Proposal |
|---|---|---|
| Google Calendar | Real code, not used by interviews | Keep, wire into scheduling |
| Zoom | Real code, environment keys only | Keep, never return fake links |
| Email (Resend/SMTP) | Works when configured | Keep as the only mailer |
| Teams, Webex | Real code, static tokens | Hide until configured |
| LinkedIn, Indeed, Naukri, Workday | Endpoints look guessed; partner access likely needed (unverified) | Hide; offer share links |
| Other job boards | Guessed URLs; GitHub Jobs and Stack Overflow Jobs have closed | Remove; consider a public job feed |
| Glassdoor, Monster, ZipRecruiter, Outlook | Credential form only | Remove |
| Database import | Lets any login make the server connect to arbitrary hosts | Disable; replace with CSV import |

## 9. Setup and quality

- **P1** `.env.example` sets `DB_DATABASE`; the code reads `DB_NAME`, so a custom name is ignored.
- **P1** `backend/data/seed-admin-mock.sql` uses hardcoded IDs that do not match a fresh seed.
- **P1** `FRONTEND_URL`, `APP_URL`, `RESEND_*` and `ZOOM_*` are undocumented.
- **P2** Seven tests exist, covering two AI helpers. ESLint reports 148 errors.
- **P2** Logos exist only as square tiles with a baked-in background; there is no standalone mark.

## Fix order

1. **Foundation:** identity from the token, roles, DTO validation, tenant creation, rate limits, secrets.
2. **Core hiring loop:** job, apply, applicant stages, interview, message, offer.
3. **Forms, portal, resume storage and parsing.**
4. **Requisitions, approvals and budget.**
5. **Notifications, activity, campaigns, search, analytics.**
6. **Integrations:** wire the real ones, hide or remove the rest.
7. **New UI system,** built on one typed API client.

## Found later, while fixing

- **P0** `npm start` pointed at a file the build did not create, so a production build never started. Fixed.
- **P0** The candidate portal gave access to an earlier application to anyone who registered with its email, without proving they own it. Registration now needs a code sent to that address.
- **P1** Importing a LinkedIn profile invented its contents. Removed.
- **P1** One person's notifications could be read by their colleagues. Fixed.
- **P1** One-time codes were written to the log in production. Now only in development.
- **P0** A fresh install could not start the backend: the lock file put `reflect-metadata` where NestJS could not find it. Fixed, and checked with a clean install.
- **P1** An application did not name the interviewer, and the general rate limit was too low for several people behind one address. Both came up in the browser tests and are fixed.

## How it was handled

| Area | Result |
|---|---|
| Accounts, security | Company from the login, one role list enforced on every route, codes hashed and limited, invitations, password reset, audit log |
| Hiring path | Rebuilt around one service for applications; covered from registration to signed offer by a browser test |
| Requisitions | Real approvers, approval rules, headcount and budget, including rejection and resubmission |
| Interface | Rewritten from scratch; no mock data and no success message before the server answers |
| Integrations | Google, Zoom and email are real or say they are not connected. Job boards that need partner contracts are parked in `backend/partner-integrations` |
| Tests | 132 API tests, 6 unit tests, 10 browser tests |

## Still open

- **Real providers are untested.** Google, Zoom and AI were only tested with stand-ins, and email with a local mail server, because no credentials were available.
- ~~Integration secrets are stored unencrypted.~~ Fixed 2026-12-29: Zoom and Google keys and sign-ins are encrypted, and older ones are encrypted when the backend starts. The key comes from `SETTINGS_SECRET`, or `JWT_SECRET` when that is empty. If it changes, companies have to connect again.
- **Uploaded resumes live in the database.** Fine to start with; move them to file storage when they grow.
- **Only one backend server** at a time: live updates do not travel between servers.
- **The database schema is new.** There is no upgrade path from a database of the old version.
- **The privacy and terms pages need a lawyer.** Their text is a starting point.
- **5 dependency advisories remain**, down from 50 after the move to NestJS 11 on 2026-12-29. All five are one finding in `domutils`, used to turn HTML emails into text. Its affected functions are not called there, and a fixed version of the packages in between does not exist yet. The `overrides` in `package.json` force fixed versions of `glob` and `ws`; remove them once TypeORM, Jest and Socket.IO ask for these themselves.
- **Outgoing mail accepts any server certificate** (`rejectUnauthorized: false` in `workera-email.service.ts`). It was set for shared mail hosts; turn it off if yours has a valid certificate.
- **The deployment guide has not been tried** on Google Cloud.
