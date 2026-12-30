# Parked partner integrations

Early adapters for LinkedIn, Indeed, Naukri, Workday, other job boards and direct
database import. They are **not compiled and not part of the running app**, because:

- LinkedIn, Indeed, Naukri and Workday only open these APIs to approved partners, so
  they cannot be tested or used without a contract and credentials. Several of the
  other job board URLs in `job-boards.service.ts` are guesses.
- They write candidates and applications directly. New code must go through
  `ApplicationsService`, which handles duplicates, history, headcount and emails.
- Database import connected to any host a user typed in, from inside your network.

What replaced them is in `src/job-boards`: posting to Telegram, a feed per board, Google for
Jobs, and one intake for applications from boards and mailboxes. There is also CSV import
(`POST /candidates/bulk/import`).

To add a board with partner credentials: describe it in `src/job-boards/boards.ts`, post to it
in `publishers.service.ts`, and hand its applications to `InboundService.receive`.
