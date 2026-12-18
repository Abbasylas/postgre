# Agent map (Claude Code and Codex): read this instead of searching

Single source of truth for coding agents. Read it before grepping. Keep it current: **when you change behaviour, update the matching row/section here in the same commit.**

## Decisions (do not re-litigate)
- **No live-database introspection.** The app never connects to a user's database to read its schema. Input is pasted/uploaded SQL or the bundled example only. Removed: `ENABLE_SCHEMA_INTROSPECTION`, `database/introspection/`, the `introspection` snapshot source in core types (the DB CHECK in `0001_init.sql` still lists it; migrations are immutable). The catalog read inside a *rehearsal* hits only the disposable `mrs_reh_*` DB on the sandbox cluster, which is fine.
- Demo mode (`APP_MODE=demo`, default) needs no DB. `APP_MODE=postgres` + failing DB => `DATABASE_UNAVAILABLE`, never silent fallback.
- User SQL is untrusted: only the rehearsal worker runs it, only on the sandbox cluster, only with `ENABLE_DATABASE_REHEARSALS=true`.
- Auth = Better Auth (email+password, TOTP 2FA, optional Google). ESM-only, so the CJS API loads it with dynamic `import()` (`auth.service.ts`, loosely typed `AuthInstance`). Better Auth's own `migrate` is never run: schema is in `database/migrations/0002_auth.sql`, `0003_two_factor.sql`, applied by `pnpm --filter @mrs/api db:migrate`.
- Google never auto-links to an unverified password account (pre-registration takeover). Linking is explicit from Settings (`/auth/link-social`). Don't set `trustedProviders`, don't disable `requireLocalEmailVerified`. OAuth-created users must have a verified email (`databaseHooks.user.create.before`).
- Google sign-in bypasses our TOTP step (documented in `docs/SECURITY.md`).
- Secrets: never `NEXT_PUBLIC_*`; only `apps/api/src/config.ts` reads `process.env` for the API; web reads only `API_URL`.
- The auto-mode classifier refused an edit weakening AGENTS.md's database rule. The user authorized *local throwaway Postgres only* (tests, `db:migrate`, rehearsal worker). No hosted DBs, no invented credentials, no `docker compose up`, no image builds.

## Where things live
| Need | Path |
|---|---|
| Pure engine (parse, analysis, compat, rollback, rehearsal policy, reports) | `packages/core/src/features/*` (consumed via built `dist/`: run `pnpm --filter @mrs/core build` after core changes) |
| Env vars + cross-checks + public flags | `apps/api/src/config.ts` |
| Error codes -> HTTP | `apps/api/src/http/errors.ts` |
| Global guards order (rate limit, same-origin, actor, per-user limit) | `apps/api/src/app.module.ts`; Express setup, `/api/auth/*` mount, Origin check, headers: `apps/api/src/app.setup.ts` |
| Auth service, `/me` | `apps/api/src/auth/{auth.service,me.controller,auth.module}.ts` |
| Rate limiting, quotas | `apps/api/src/rate-limit/*`; quotas in `projects.service.ts`, `rehearsals.service.ts` |
| Repositories (interface, memory, postgres) | `apps/api/src/repositories/*`; contract: `apps/api/tests/integration/repositories.contract.ts` |
| Rehearsal executor, queue, worker | `apps/api/src/rehearsal/*` (worker entry `main.ts`) |
| SQL migrations | `database/migrations/*.sql`, runner `apps/api/src/db/migrate.ts` |
| CSP, nonce | `apps/web/src/proxy.ts`; security headers `apps/web/next.config.ts` |
| Server fetch to API | `apps/web/src/lib/server-api.ts`; browser fetch `lib/api.ts`; Better Auth calls `lib/auth-client.ts`; DTOs `lib/dto.ts` |
| Auth UI | `apps/web/src/components/auth/{auth-form,google-button,account-security,sign-out}.tsx`, `app/(auth)/login/page.tsx`, `app/(studio)/settings/page.tsx` |
| Pages | `apps/web/src/app/`: `/`, `(studio)/dashboard|projects|projects/[id]|projects/[id]/schema|settings`, `(workbench)/migrations/[id]` (tabs: SQL, Findings, Diff, Schema map, Dependencies, Rollout, Rollback, Rehearsal, Report) |
| First-deploy checklist for the owner | `BEFORE-FIRST-DEPLOY.md` |
| Docker / deploy | `docker-compose.yml`, `Dockerfile`, `docker/sandbox/*`, `docs/DEPLOYMENT.md` (never started in this env) |
| Design tokens | `apps/web/src/app/globals.css`, spec `docs/DESIGN.md` |

## Tests (what to run)
- No DB: `pnpm lint && pnpm typecheck && pnpm test && pnpm build` (core 52, api 57).
- e2e (demo mode, ports API 4000 / web 3100): `pnpm --filter @mrs/web test:e2e --trace off`. 24 tests. Needs nothing already on 3100/4000. Occasionally the first a11y test times out on a cold/loaded start; rerun.
- Postgres (throwaway local only): `pnpm --filter @mrs/api test:postgres` with `TEST_DATABASE_URL` (db name ends `_test`, migrated) and `TEST_SANDBOX_URL`. 63 tests: repos contract, rehearsal, real Better Auth, Google (mocked Google), seed SQL.
- Test harness: `apps/api/tests/support/http.ts` (`startApp(env,{fakeAuth})`; fake users named `goog*` act as Google-only).

## Change log (newest first)
- Removed live-database introspection (flag, SQL file, test, docs). Added this map + `CLAUDE.md`.
- Google sign-in: config `GOOGLE_CLIENT_ID/SECRET` (both or neither, needs `AUTH_ENABLED`), `/me` returns `googleEnabled`, `user.hasPassword`, `user.providers`; `REAUTH_REQUIRED` (403) for Google-only deletion with a stale session (`freshAge` 300 s); compose adds an `egress` network to the api for the token exchange; `docs/DEPLOYMENT.md` has the Google Cloud steps. Real Google round trip NOT tested (mocked).
- Account deletion `DELETE /api/me`, per-user rate-limit bucket, TOTP 2FA, seed SQL executed on throwaway DB.
- Better Auth, rate limits + quotas, nonce CSP, hardened Docker stack (edge/backend/sandbox networks, resource limits).
- Rehearsal executor/queue/worker, Postgres repositories, migration runner (verified on throwaway PG16).
- Engine, workbench UI, docs, e2e/a11y, NestJS split.

## Still open (needs the user)
Google Cloud OAuth client, first real `docker compose up`, TLS reverse proxy and `TRUST_PROXY_HOPS=2`, mail provider (email verification, password reset), shared rate-limit store for multi-instance.
