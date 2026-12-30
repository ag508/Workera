# Workera backend

NestJS, TypeORM and PostgreSQL. Setup is in the [main README](../README.md).

## Rules that keep it safe to change

- **The company comes from the login, never from the request.** Every query filters by the tenant in the token. An `undefined` filter throws instead of matching the first row.
- **Every route needs a team login unless it says otherwise.** `@Public()` opens it, `@CandidateOnly()` is for the portal, `@Roles(...)` narrows it. Viewers may only read, except where `@AnyRole()` allows more.
- **Every request body has a DTO with validators.** Unknown fields are dropped.
- **Applications change only through `ApplicationsService`.** It handles duplicates, allowed stage changes, history, headcount, budget and notifications.
- **Nothing pretends.** If a provider is not connected, the response says so.

## Where things are

| Folder in `src/` | What |
|---|---|
| `auth`, `users` | Login, codes, invitations, roles |
| `requisitions`, `organization` | Approvals, headcount, budget; departments, grades, approval rules, company page |
| `jobs`, `applications`, `candidates`, `interviews` | The hiring path |
| `integrations` | Application forms, candidate portal, job feed, Google and Zoom |
| `messages`, `notifications`, `campaigns`, `email` | Communication |
| `ai`, `search`, `analytics` | Matching, search by need, reports |
| `audit`, `gdpr`, `files`, `realtime`, `scheduler` | Support |
| `database` | Entities and migrations |
| `demo` | The demo company |

## Database changes

Development follows the entities directly. Production only runs migrations, automatically on start. After changing an entity, create a migration against an empty database that has all earlier migrations, with `DB_NAME` pointing at it:

```bash
npm run migration:run
npm run migration:generate -- src/database/migrations/DescribeTheChange
```

Read the generated file before committing it.

## Production

```bash
npm run build
NODE_ENV=production npm start     # needs JWT_SECRET
```

`GET /health` reports that the server runs, `GET /health/ready` that it reaches the database.
