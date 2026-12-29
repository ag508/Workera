# Features and test results

Tested on 29 December 2026 in a real browser, on the demo company, with several roles signed in.
Emails were caught by test mailboxes. NVIDIA, Cloudflare, Zoom and Resend were also tried with real keys.

| Mark | Meaning |
|---|---|
| Works | Tested, does what it should |
| Stand-in only | Tested with a local replacement, not with the real service |
| Needs a key | Built, but not tested with the real service |
| Missing | Not built |

## The 17 faults found in that test, all fixed

Each has a test in `backend/test/e2e/repairs.e2e.ts`, `backend/test/resume-rules.spec.ts` or `frontend/tests`, except 17.

| | Fault | Now |
|---|---|---|
| 1 | Candidate emails had blank fields and dead buttons | Every field is filled; a button only appears when it leads somewhere |
| 2 | Applying signed in lost the resume | The resume from the profile is sent unless another one is chosen |
| 3 | Deleting a message deleted it for both | Delete, star and archive only affect the person who does it |
| 4 | A scheduled campaign could not be paused | It can, and waits for its time again when resumed |
| 5 | Candidate search ignored skills | Skills are searched |
| 6 | Two first visitors at once could see an error on an application page | They share one form; six visitors at once tested |
| 7 | Poor reading of resumes without AI | Reads name, phone, location, jobs, education and skills. Unusual layouts still come out incomplete |
| 8 | Unreadable files accepted silently | Empty and wrong files are refused at once; the text in scans is recognized, and a message says when that fails |
| 9 | "Answer by email" was not true | With a connected mailbox, answers appear in the conversation. Without one, they go to the teammate's own address |
| 10 | Interviewers got no email | They do when an interview is booked, changed or cancelled |
| 11 | Recruiters got no email about an offer's answer | The person who sent the offer does |
| 12 | Reminders only by hand | Sent automatically a day ahead, once |
| 13 | Video interviews without a link, no warning | There is a warning |
| 14 | Invitations looked like a sign-in code | They name the company, the inviter and the role, with a link that works for 7 days |
| 15 | One bad row stopped a list import | Good rows are added; bad ones are listed with their row number |
| 16 | Links at the bottom of emails led to workera.ai | They lead to this installation |
| 17 | The mail server had to support TLS | `SMTP_TLS=false` allows a simple test mailbox |

## Still missing

- Files attached to an answer by email are named in the conversation, but stay in the mailbox.
- Scans are read in English letters only: accents can come out wrong, and other scripts are not read. Photos (JPG, PNG) are not accepted as resumes.
- After 3 pages, a scan is not read further.

## Features

### Hiring requests

| Feature | Result |
|---|---|
| Write, edit, delete and search requisitions | Works |
| Approval steps by rule (HR, Finance, department head, executive) | Works |
| Approve, reject with a reason, send back, hold, cancel | Works |
| Hand an approval to someone else, take it back | Works |
| Reserve and release budget, refuse when it is too small | Works |
| Emails to approvers and requesters | Works |
| Publish an approved position as a job; mark it filled after the hire | Works |

### Jobs

| Feature | Result |
|---|---|
| Write, edit, copy, publish, close, publish again, delete | Works |
| Job description draft | Works, with AI and without |
| Application form with own questions | Works |
| Links that remember the source (LinkedIn, Indeed and others) | Works |
| Choose job boards when publishing; changes and closing follow | Works |
| Post to a Telegram channel | Built, **switched off** and hidden. For a customer who asks: `TELEGRAM_FOR=their-company` in `backend/.env`, or `all`. Tested with a stand-in, not yet with a real bot |
| Job lists for Adzuna, Jooble, Talent.com, Careerjet, LinkedIn, Indeed, ZipRecruiter | Works; not registered with a real board |
| Google for Jobs | Built; needs a public website |
| Careers page for each company | Works |
| Posting to LinkedIn or Indeed through their API | Not possible without a partner contract |
| Posting to Naukri, foundit or Shine | By hand; they need their own contract |

### Resumes and candidates

| Feature | Result |
|---|---|
| Resume as PDF, Word or text, up to 10 MB | Works |
| Reading details from a resume | Works, with AI and without |
| Resume from the careers page, as a guest or signed in | Works |
| Resume added by a recruiter | Works |
| Resume added by the candidate in their profile | Works |
| Import a list (CSV) | Works |
| Applications from an email inbox | Works, tested with a real mailbox |
| Applications sent by a job board (Talent.com format) | Works; tested with a stand-in |
| Unclear applications wait for a person | Works |
| Resumes from a folder, up to 300 files, straight to a job if wanted | Works |
| Scanned resumes | Works; read on the server itself, nothing is sent out |
| Search by name, email or skill | Works |
| Search by need | Works, by meaning and by words |
| Tags, email to several people, export, delete | Works |

### Applicants

| Feature | Result |
|---|---|
| Stages, one by one or several at once | Works |
| Match score and "Best fit" ranking | Works, with AI and without |
| Notes, reject with an email | Works |
| Offer, accept, decline | Works |

### Interviews

| Feature | Result |
|---|---|
| Video and in person, with interviewer and notes | Works |
| Change the time or link, confirm, cancel | Works |
| Reminder | Works, automatically and by hand |
| Feedback with a rating | Works |
| "Only mine" | Works |
| Zoom links | Works, tested with a real account |
| Google Meet links | Needs a key: keys accepted, sign-in still to do |

### Messages and campaigns

| Feature | Result |
|---|---|
| Messages between team and candidate, both ways, with email notice | Works |
| Star, archive, search | Works |
| Delete a message | Works |
| 16 designed emails, those to candidates in the company's name and with its logo | Works; all accepted by Resend. `npm run preview:emails` shows them |
| Emails that cannot be sent at once are kept, also over a restart, and tried again for up to three days. If one is lost, its author gets a notice | Works, tested with a stopped server. **Settings > Connections** shows how many are waiting |
| Campaigns wait while the email service cannot be reached or its daily limit is used up | Works; they can still be paused or cancelled |
| Answer by email, shown in the conversation | Works, tested with a real mailbox; needs a connected mailbox |
| Campaign: choose people, fill in names, send, unsubscribe | Works |
| Campaign: schedule, cancel, delete | Works |
| Campaign: pause a scheduled one | Works |

### Candidate portal

| Feature | Result |
|---|---|
| Account with an emailed code, sign in, forgotten password | Works |
| Applications, withdraw, interviews, messages, offers | Works |
| Profile, saved jobs, suggested jobs | Works |
| Download own data, delete the account | Works |
| Phone layout | Works |

### Team and settings

| Feature | Result |
|---|---|
| Register a company, first steps | Works |
| Four roles with different rights | Works |
| Invite and block teammates | Works |
| Profile, password, forgotten password | Works |
| Departments, locations, grades, cost centers, approval rules, business units | Works |
| Careers page texts, standard form | Works |
| Analytics with CSV export | Works |
| Search in the header, notifications | Works |
| Audit log | Works |

## AI

Model: `thinkingmachines/inkling-2-mini`. Search by meaning uses Cloudflare's `embeddinggemma-2` when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set, else `nvidia/nemotron-3.5-embed-1b`, because Inkling cannot do that part. NVIDIA's model did not answer on 29 December 2026.
The two models used before are no longer in NVIDIA's list.

1. Create a key at https://build.nvidia.com/thinkingmachines/inkling-2-mini ("Get API Key").
2. In `backend/.env`, set `NVIDIA_NIM_API_KEY=your-key`, without a `#` in front.
3. Restart the backend.
4. Run `npm run check:ai` in the project folder.

NVIDIA's free trial is for testing only and does not allow personal data. Use made-up resumes with it.

## Demo accounts added for these tests

All use the password `workera-demo-1`.

| Email | Role |
|---|---|
| `adam@example.com` | Admin |
| `sarah@example.com`, `nadia@example.com` | Recruiter |
| `mike@example.com`, `theo@example.com` | Hiring manager |
| `elena@example.com` | Hiring manager, heads Engineering |
| `priya@example.com` | Viewer, approves for HR |
| `omar@example.com` | Viewer, approves for Finance |
| `vera@example.com` | Viewer |
| `hana.lindqvist@example.com`, `mei.wolfe@example.com`, `ingrid.mbeki@example.com` | Candidate, company `demo` |
