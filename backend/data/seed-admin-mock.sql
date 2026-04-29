-- ============================================================================
-- Workera admin mock-data seed
-- Idempotent: re-running deletes admin mock rows and recreates them.
-- Targets ONLY the admin recruiter (admin@workera.ai) and admin candidate
-- (candidate@workera.ai). Newly registered tenants/users see empty state.
-- ============================================================================

\set TENANT_ID '11111111-1111-1111-1111-111111111111'
\set ADMIN_USER_ID '3ede3422-0284-47c5-881a-3dd151f6d715'
\set ADMIN_CANDIDATE_USER_ID '99999999-9999-9999-9999-999999999999'
\set ADMIN_CANDIDATE_ID '88888888-8888-8888-8888-888888888888'
\set ADMIN_CANDIDATE_APP_ID '77777777-7777-7777-7777-777777777777'
\set ADMIN_CANDIDATE_INTERVIEW_ID '66666666-6666-6666-6666-666666666666'
\set CAND_PW_HASH '$2b$10$XhPQUwx8ussvb6jfS1zkterIUKVQ/96fmmqTZDNOn0eo.WmIS8ekK'

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Clean up prior runs (only admin-tagged rows)
-- ----------------------------------------------------------------------------

DELETE FROM messages       WHERE "tenantId" = :'TENANT_ID' AND "senderEmail" IN ('admin@workera.ai', 'candidate@workera.ai')
                              OR "recipientEmail" IN ('admin@workera.ai', 'candidate@workera.ai');
DELETE FROM notifications  WHERE "tenantId" = :'TENANT_ID' AND "userId" = :'ADMIN_USER_ID';
DELETE FROM form_submissions WHERE "candidateUserId" = :'ADMIN_CANDIDATE_USER_ID';
DELETE FROM application_forms WHERE "tenantId" = :'TENANT_ID' AND "isDefault" = false;
DELETE FROM interviews WHERE id = :'ADMIN_CANDIDATE_INTERVIEW_ID';
DELETE FROM applications WHERE id = :'ADMIN_CANDIDATE_APP_ID';
DELETE FROM candidates WHERE id = :'ADMIN_CANDIDATE_ID';
DELETE FROM candidate_users WHERE "tenantId" = :'TENANT_ID' AND email = 'candidate@workera.ai';

-- ----------------------------------------------------------------------------
-- 2. Admin candidate user
-- ----------------------------------------------------------------------------

INSERT INTO candidate_users (
  id, email, "firstName", "lastName", phone, "passwordHash",
  "profilePictureUrl", "resumeUrl", "linkedinUrl", "githubUrl", "portfolioUrl",
  bio, skills, location, "isEmailVerified", "emailVerifiedAt",
  "tenantId", "savedJobIds", "onboardingCompleted", "onboardingCompletedAt",
  "tutorialDismissed", headline, "yearsOfExperience", "currentCompany", "currentTitle",
  "createdAt", "updatedAt"
) VALUES (
  :'ADMIN_CANDIDATE_USER_ID',
  'candidate@workera.ai',
  'Workera',
  'Candidate',
  '+1 (415) 555-0142',
  :'CAND_PW_HASH',
  'https://i.pravatar.cc/200?u=workera-admin-candidate',
  'https://example.com/resumes/workera-candidate.pdf',
  'https://www.linkedin.com/in/workera-candidate',
  'https://github.com/workera-candidate',
  'https://workera.ai',
  'Senior full-stack engineer focused on AI-powered recruitment platforms. Building Workera in production.',
  -- TypeORM `simple-json` stores arrays as JSON-encoded text, NOT as PG arrays.
  '["TypeScript","React","Next.js","Node.js","NestJS","PostgreSQL","AI/ML","RAG","Docker"]',
  'San Francisco, CA',
  true,
  NOW() - INTERVAL '40 days',
  :'TENANT_ID',
  '["f557cb30-63a5-4804-b73e-821948ce701a","9a05c322-65de-483d-a10c-8ff2829a2a12","0786fe65-a297-421b-8509-a08f23ee6385"]',
  true,
  NOW() - INTERVAL '38 days',
  true,
  'Senior Full-Stack Engineer · AI / Recruitment',
  7,
  'Workera',
  'Senior Engineer',
  NOW() - INTERVAL '40 days',
  NOW() - INTERVAL '1 day'
);

-- ----------------------------------------------------------------------------
-- 3. Application forms (one per job) so candidate submissions can join job
-- ----------------------------------------------------------------------------

INSERT INTO application_forms (id, title, description, "jobId", fields, settings, "isActive", slug, "welcomeMessage", "thankYouMessage", "submissionCount", "tenantId", "isTemplate", "isDefault", "createdAt", "updatedAt")
SELECT
  gen_random_uuid(),
  j.title || ' — Application',
  'Apply to ' || j.title,
  j.id,
  '[{"id":"name","label":"Full name","type":"text","required":true},{"id":"email","label":"Email","type":"email","required":true},{"id":"resume","label":"Resume","type":"file","required":true},{"id":"why","label":"Why this role?","type":"textarea","required":false}]',
  '{"collectResume":true,"collectCoverLetter":true}',
  true,
  lower(regexp_replace(j.title, '\W+', '-', 'g')) || '-' || substring(j.id::text, 1, 8),
  'Thanks for considering ' || j.title || ' at Workera.',
  'Application received! We will be in touch soon.',
  0,
  :'TENANT_ID',
  false,
  false,
  NOW() - INTERVAL '20 days',
  NOW() - INTERVAL '20 days'
FROM jobs j
WHERE j."tenantId" = :'TENANT_ID';

-- ----------------------------------------------------------------------------
-- 4. Form submissions = candidate portal applications for the admin candidate
-- ----------------------------------------------------------------------------

-- Senior Frontend Engineer  -> interview_scheduled
INSERT INTO form_submissions (id, "formId", "candidateUserId", data, "resumeUrl", "coverLetter", status, "aiMatchScore", "aiAnalysis", "tenantId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), af.id, :'ADMIN_CANDIDATE_USER_ID',
       '{"name":"Workera Candidate","email":"candidate@workera.ai","why":"Strong TS/React fit"}',
       'https://example.com/resumes/workera-candidate.pdf', 'I would love to bring my AI/RAG background to your frontend platform.',
       'interview_scheduled', 0.94, '"Strong match — exceeds front-end requirements; senior-level React/TS depth."',
       :'TENANT_ID', NOW() - INTERVAL '15 days', NOW() - INTERVAL '2 days'
FROM application_forms af WHERE af."jobId" = 'f557cb30-63a5-4804-b73e-821948ce701a' LIMIT 1;

-- Backend Developer -> under_review
INSERT INTO form_submissions (id, "formId", "candidateUserId", data, "resumeUrl", "coverLetter", status, "aiMatchScore", "aiAnalysis", "tenantId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), af.id, :'ADMIN_CANDIDATE_USER_ID',
       '{"name":"Workera Candidate","email":"candidate@workera.ai","why":"NestJS + Postgres in production"}',
       'https://example.com/resumes/workera-candidate.pdf', 'NestJS, Postgres and pgvector experience here — happy to dive in.',
       'under_review', 0.88, '"Good fit — backend and DB stack aligns; light on Go but strong on TS."',
       :'TENANT_ID', NOW() - INTERVAL '10 days', NOW() - INTERVAL '6 days'
FROM application_forms af WHERE af."jobId" = '0786fe65-a297-421b-8509-a08f23ee6385' LIMIT 1;

-- Product Designer -> shortlisted
INSERT INTO form_submissions (id, "formId", "candidateUserId", data, "resumeUrl", "coverLetter", status, "aiMatchScore", "aiAnalysis", "tenantId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), af.id, :'ADMIN_CANDIDATE_USER_ID',
       '{"name":"Workera Candidate","email":"candidate@workera.ai","why":"Design-engineer hybrid"}',
       'https://example.com/resumes/workera-candidate.pdf', 'I bridge design and engineering — happy to share Figma case studies.',
       'shortlisted', 0.81, '"Hybrid background; portfolio adds value beyond PM/eng track."',
       :'TENANT_ID', NOW() - INTERVAL '7 days', NOW() - INTERVAL '3 days'
FROM application_forms af WHERE af."jobId" = '9a05c322-65de-483d-a10c-8ff2829a2a12' LIMIT 1;

-- Product Manager -> submitted
INSERT INTO form_submissions (id, "formId", "candidateUserId", data, "resumeUrl", "coverLetter", status, "aiMatchScore", "aiAnalysis", "tenantId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), af.id, :'ADMIN_CANDIDATE_USER_ID',
       '{"name":"Workera Candidate","email":"candidate@workera.ai","why":"PM-engineering crossover"}',
       'https://example.com/resumes/workera-candidate.pdf', 'Cross-functional experience leading recruitment-AI projects.',
       'submitted', 0.72, '"Decent overlap — would benefit from explicit PM tenure."',
       :'TENANT_ID', NOW() - INTERVAL '3 days', NOW() - INTERVAL '3 days'
FROM application_forms af WHERE af."jobId" = 'cc90c543-6aa3-4b33-ab5a-3ae488a2717e' LIMIT 1;

-- DevOps Engineer -> rejected
INSERT INTO form_submissions (id, "formId", "candidateUserId", data, "resumeUrl", "coverLetter", status, "aiMatchScore", "aiAnalysis", "tenantId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), af.id, :'ADMIN_CANDIDATE_USER_ID',
       '{"name":"Workera Candidate","email":"candidate@workera.ai"}',
       'https://example.com/resumes/workera-candidate.pdf', 'Some Docker/K8s exposure but limited prod ownership.',
       'rejected', 0.46, '"Below threshold for senior DevOps role — limited K8s/Terraform depth."',
       :'TENANT_ID', NOW() - INTERVAL '20 days', NOW() - INTERVAL '14 days'
FROM application_forms af WHERE af."jobId" = '1c8eae3c-b762-4938-945b-371cb0dcce09' LIMIT 1;

-- ----------------------------------------------------------------------------
-- 5. Notifications for the admin recruiter
-- ----------------------------------------------------------------------------

INSERT INTO notifications (id, "tenantId", "userId", type, title, description, "isRead", link, metadata, "createdAt") VALUES
  (gen_random_uuid(), :'TENANT_ID', :'ADMIN_USER_ID', 'application',  'New applicant: Workera Candidate', 'Applied to Senior Frontend Engineer · Match 94%',  false, '/dashboard/jobs/f557cb30-63a5-4804-b73e-821948ce701a/applicants', '{"matchScore":0.94}', NOW() - INTERVAL '2 hours'),
  (gen_random_uuid(), :'TENANT_ID', :'ADMIN_USER_ID', 'interview',    'Interview tomorrow', 'Workera Candidate · Senior Frontend Engineer · 10:00 AM',         false, '/dashboard/interviews',                                              '{}',                  NOW() - INTERVAL '5 hours'),
  (gen_random_uuid(), :'TENANT_ID', :'ADMIN_USER_ID', 'message',      'New message from Diana Prince', 'About the Product Designer offer',                       false, '/dashboard/messages',                                                '{}',                  NOW() - INTERVAL '1 day'),
  (gen_random_uuid(), :'TENANT_ID', :'ADMIN_USER_ID', 'pipeline',     'Pipeline update', '3 candidates moved to Shortlisted today',                                  true,  '/dashboard/shortlist',                                               '{}',                  NOW() - INTERVAL '2 days'),
  (gen_random_uuid(), :'TENANT_ID', :'ADMIN_USER_ID', 'system',       'AI ranking complete', 'Backend Developer · 12 applicants ranked',                            true,  '/dashboard/jobs/0786fe65-a297-421b-8509-a08f23ee6385/applicants',     '{}',                  NOW() - INTERVAL '3 days');

-- ----------------------------------------------------------------------------
-- 6. Messages — recruiter <-> candidates and platform messages
-- ----------------------------------------------------------------------------

INSERT INTO messages (id, "tenantId", "senderName", "senderEmail", "senderAvatar", "recipientEmail", "recipientName", subject, content, preview, unread, starred, archived, "candidateId", "jobTitle", "emailNotificationSent", "createdAt", "updatedAt") VALUES
  (gen_random_uuid(), :'TENANT_ID', 'Workera Candidate',     'candidate@workera.ai',         'https://i.pravatar.cc/100?u=workera-admin-candidate', 'admin@workera.ai',           'Sarah Jenkins',     'Re: Senior Frontend Engineer interview', 'Thanks for the chat earlier today — looking forward to the on-site. I have a few questions about the team I would love to discuss.', 'Thanks for the chat earlier today — looking forward to the on-site...', true,  false, false, :'ADMIN_CANDIDATE_USER_ID', 'Senior Frontend Engineer', true, NOW() - INTERVAL '6 hours',  NOW() - INTERVAL '6 hours'),
  (gen_random_uuid(), :'TENANT_ID', 'Diana Prince',          'diana.prince@example.com',     'https://i.pravatar.cc/100?u=diana',                   'admin@workera.ai',           'Sarah Jenkins',     'About the Product Designer offer',        'Hi Sarah — I have a few questions about the equity component before I sign. Could we hop on a call this week?',                  'Hi Sarah — I have a few questions about the equity...',                false, true,  false, '5baf5f99-f761-4df6-b052-3f4d15b29530',                       'Product Designer',         true, NOW() - INTERVAL '1 day',    NOW() - INTERVAL '1 day'),
  (gen_random_uuid(), :'TENANT_ID', 'Bob Johnson',           'bob.johnson@example.com',      'https://i.pravatar.cc/100?u=bob',                     'admin@workera.ai',           'Sarah Jenkins',     'Available for the take-home',             'I can get the take-home back to you by Friday. Anything specific you''d like me to focus on?',                                    'I can get the take-home back to you by Friday...',                       true,  false, false, 'f6c3a357-4d04-478b-809e-5833753858ca',                       'Backend Developer',        true, NOW() - INTERVAL '3 days',   NOW() - INTERVAL '3 days'),
  (gen_random_uuid(), :'TENANT_ID', 'Sarah Jenkins',         'admin@workera.ai',             'https://i.pravatar.cc/100?u=sarah',                   'candidate@workera.ai',       'Workera Candidate', 'Welcome to Workera!',                     'Hi Workera — thanks for applying! Your application is under review; we will reach out within 3-5 business days.',                'Hi Workera — thanks for applying! Your application is...',              false, false, false, :'ADMIN_CANDIDATE_USER_ID',                                   'Senior Frontend Engineer', true, NOW() - INTERVAL '14 days',  NOW() - INTERVAL '14 days'),
  (gen_random_uuid(), :'TENANT_ID', 'Workera Talent',        'talent@workera.ai',            NULL,                                                  'admin@workera.ai',           'Sarah Jenkins',     'Weekly pipeline digest',                  '5 active jobs · 12 new applications · 3 interviews scheduled this week. Top match: Workera Candidate (94%).',                     '5 active jobs · 12 new applications · 3 interviews...',                 false, false, false, NULL,                                                          NULL,                       false, NOW() - INTERVAL '4 days',   NOW() - INTERVAL '4 days');

-- ----------------------------------------------------------------------------
-- 7. Recruiter-side mirror: candidates + application + interview
--    so the candidate portal's interviews tab has a real entry to display.
-- ----------------------------------------------------------------------------

INSERT INTO candidates (id, email, "firstName", "lastName", phone, location, skills, linkedin, github, portfolio, "tenantId", "createdAt", "updatedAt", password)
VALUES (
  :'ADMIN_CANDIDATE_ID',
  'candidate@workera.ai',
  'Workera',
  'Candidate',
  '+1 (415) 555-0142',
  'San Francisco, CA',
  -- candidates.skills is also simple-json (text holding JSON)
  '["TypeScript","React","Next.js","Node.js","NestJS","PostgreSQL","AI/ML","RAG","Docker"]',
  'https://www.linkedin.com/in/workera-candidate',
  'https://github.com/workera-candidate',
  'https://workera.ai',
  :'TENANT_ID',
  NOW() - INTERVAL '15 days',
  NOW() - INTERVAL '2 days',
  NULL
);

INSERT INTO applications (id, "jobId", "candidateId", status, "matchScore", "aiAnalysis", notes, "createdAt", "updatedAt")
VALUES (
  :'ADMIN_CANDIDATE_APP_ID',
  'f557cb30-63a5-4804-b73e-821948ce701a',  -- Senior Frontend Engineer
  :'ADMIN_CANDIDATE_ID',
  'interview',
  0.94,
  '"Strong match — exceeds front-end requirements; senior-level React/TS depth."',
  'Top-of-funnel candidate. Move to on-site.',
  NOW() - INTERVAL '15 days',
  NOW() - INTERVAL '2 days'
);

INSERT INTO interviews (id, "applicationId", type, status, "scheduledAt", "durationMinutes", "meetingLink", location, notes, "interviewerId", title, duration, "videoPlatform", "videoMeetingId", "tenantId", "createdAt", "updatedAt")
VALUES (
  :'ADMIN_CANDIDATE_INTERVIEW_ID',
  :'ADMIN_CANDIDATE_APP_ID',
  'technical',
  'scheduled',
  NOW() + INTERVAL '2 days' + INTERVAL '10 hours',
  60,
  'https://meet.google.com/workera-admin-candidate',
  'Remote · Google Meet',
  'Algorithm + system design · 2 rounds back-to-back',
  :'ADMIN_USER_ID',
  'Technical interview — Senior Frontend Engineer',
  60,
  'google_meet',
  'workera-admin-candidate',
  :'TENANT_ID',
  NOW() - INTERVAL '4 days',
  NOW() - INTERVAL '1 day'
);

COMMIT;

\echo 'Seed complete.'
\echo 'Recruiter admin: admin@workera.ai  (id: 3ede3422-0284-47c5-881a-3dd151f6d715)'
\echo 'Candidate admin: candidate@workera.ai  /  Workera@2026'
\echo 'Candidate admin id: 99999999-9999-9999-9999-999999999999'
