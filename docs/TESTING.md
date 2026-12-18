# Testing

| Layer | Command | Covers |
|---|---|---|
| Core unit | `pnpm --filter @mrs/core test` | Parser positions, statement handlers, rules and scoring scenarios, rollout simulation, rehearsal SQL policy |
| API | `pnpm --filter @mrs/api test` | Repository contract (memory implementation), the HTTP API via supertest on a fresh Nest app per test, and `security.test.ts`: sessions and per-user isolation (fake session provider), config refusals, rate-limit classes, per-user budgets and proxy trust, quotas, account-deletion rules, auth-route origin check, response headers |
| E2E | `pnpm build && pnpm test:e2e` | Playwright at 1440 / 834 / 390 (API rate limiting is switched off for this suite): CSP header, zero CSP violations on every page, injected inline script blocked; workbench tabs, project + schema import + migration flow, rollout editor, report exports, internal link check, invalid and unsupported SQL, destructive migration, API failure, 404, no horizontal scroll, axe accessibility in light and dark, skip link |
| Database (opt-in) | `pnpm --filter @mrs/api test:postgres` | The Postgres repositories against `repositories.contract.ts`, and real Better Auth sign-up/sign-in/sign-out, per-user isolation, account deletion with cascade, and TOTP two-step verification driven by a real RFC 6238 generator (`auth.postgres.test.ts`), Google sign-in with a mocked Google (`google.postgres.test.ts`: authorize URL, PKCE/state, verified user creation, encrypted tokens, no auto-link to unverified password accounts, explicit link, email mismatch, unverified Google email, forged state, closed registration, Google-only deletion), the seed and introspection SQL files executed read-only (`database-files.postgres.test.ts`), and the rehearsal executor, queue and worker against a separate sandbox cluster: SQLSTATE capture, statement timeout (57014), refusals, cancellation, divergence reporting, no leftover `mrs_reh_*` databases |

Every repository implementation must pass `apps/api/tests/integration/repositories.contract.ts`. **The default commands need no database.** The database suite needs
`TEST_DATABASE_URL` (name must end in `_test`: it truncates tables) and `TEST_SANDBOX_URL`, and is excluded from `pnpm test`. Tests assert behaviour; none are skipped.
Last verified result on throwaway PostgreSQL 16: 36/36 (14 contract + 22 rehearsal/worker); default suites: core 52, API 32; e2e 21.
The e2e suite uses the sandbox's pre-installed Chromium and `--trace off`.
