# Migration Rehearsal Studio

Analyse, visualise and validate PostgreSQL schema migrations **before** they reach production.
Paste a baseline schema and a migration; get the locks it would take, what it would break, which
release of your application fails at which rollout stage, a rollback plan, and an exportable report.

**Stack:** Next.js (`apps/web`) · NestJS (`apps/api`) · shared pure engine (`packages/core`) · pnpm workspace.

> **Demo mode is the default and needs no database.** Everything shown is *static analysis* or
> *static simulation*: SQL is parsed with the real PostgreSQL grammar (`libpg-query`) and modelled. **No SQL is ever executed.**
> Real rehearsals (actual durations, lock waits) need PostgreSQL and are disabled until the owner authorizes database setup.

## Quick start

```bash
pnpm install
pnpm dev          # core watch + NestJS on :4000 + Next.js on :3000
# open http://localhost:3000
```

Checks:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm test:e2e     # Playwright; run `pnpm build` first. Uses ports 4000 and 3100.
```

## Layout

| Path | What |
|---|---|
| `packages/core` | Pure domain logic: parser wrapper, schema model, statement handlers, rules, diff, dependencies, rollback, rollout simulation, reports, fixtures. No I/O, no frameworks. |
| `apps/api` | NestJS: controllers → services → repositories. Demo (in-memory) repositories; Postgres mode reports `DATABASE_UNAVAILABLE`. |
| `apps/web` | Next.js UI. The browser calls same-origin `/api/*`; Next rewrites it to NestJS. |
| `database/` | Migrations (verified on a throwaway PG16), a demo seed and read-only introspection SQL (the last two not executed). See `docs/DATABASE.md`. |
| `docs/` | `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `SECURITY.md`, `TESTING.md`, `LIMITATIONS.md`. |

See `PLAN.md` for decisions and phases, and `AGENTS.md` for the rules agents must follow.

## Configuration

Only `apps/api/src/config.ts` reads `process.env` for the API (see `.env.example`). The web app reads only the
non-secret `API_URL`, in `apps/web/next.config.ts` and `apps/web/src/lib/server-api.ts`.
`API_URL` is **baked into the `/api` rewrite at `next build`** time: set it when building (the Dockerfile does).
