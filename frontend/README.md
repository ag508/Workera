# Workera frontend

Next.js (App Router), Tailwind and TanStack Query. Setup is in the [main README](../README.md).

## Layers

Each layer uses only the ones above it, so a new look does not touch functions and a new function does not need new styling.

| Layer | Where | Change it to |
|---|---|---|
| Tokens | `app/globals.css` | Change colors, type, corners everywhere |
| Building blocks | `components/ui` | Change how every button, field, table or dialog looks |
| Data | `lib/api` (typed calls), `lib/query.ts` | Follow a backend change; types show every page it affects |
| Wording | `lib/labels.ts` | Rename a stage, role or status everywhere |
| Domain parts | `components/domain`, `components/settings` | Change a form or table used on several pages |
| Landing page | `components/site` | Change its scenes and motion; the text is in `app/(site)/page.tsx` |
| Pages | `app` | Arrange the parts |

## Conventions

- Pages never call `fetch`. They use `lib/api`, which adds the login, handles expiry and turns errors into readable messages.
- Use `useAction` for anything that changes data. It shows the result or the error, and refreshes what is on screen. Never show success before the server has answered.
- Use tokens such as `bg-pine` or `text-slate`. Tailwind's own colors and text sizes are switched off, so a wrong one has no effect.
- Every page has a name on the browser tab: `metadata` in its `layout.tsx` or `page.tsx`. `PageHeader` replaces it with the open person or job.
- Filters and tabs live in the address, so links and the back button work.
- The team and candidate logins are separate. Both can be open in one browser.

## Brand

The logo is redrawn from `public/images/brand` as vector shapes in `components/brand/logo.tsx`. Its folded ribbon is also the hiring pipeline (`components/brand/ribbon.tsx`), used wherever a stage appears.

## Before you hand in a change

```bash
npm run typecheck && npm run lint && npm run build
npm run test:ui
```

If a page gets a new step, add it to the journeys in `tests/`.
