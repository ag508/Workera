# Parked partner integrations

Early adapters for LinkedIn, Indeed, Naukri, Workday, other job boards and direct
database import. They are **not compiled and not part of the running app**, because:

- LinkedIn, Indeed, Naukri and Workday only open these APIs to approved partners, so
  they cannot be tested or used without a contract and credentials. Several of the
  other job board URLs in `job-boards.service.ts` are guesses.
- They write candidates and applications directly. New code must go through
  `ApplicationsService`, which handles duplicates, history, headcount and emails.
- Database import connected to any host a user typed in, from inside your network.

What works today instead: the public job feed (`GET /integrations/jobs/feed/:company`),
tracked apply links (`?source=linkedin`), and CSV import (`POST /candidates/bulk/import`).

To bring one back: get the partner credentials, move the file to `src/integrations`,
send its results through `ApplicationsService`, and add it to `IntegrationsModule`.
