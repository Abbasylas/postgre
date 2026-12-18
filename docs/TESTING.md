# Testing

| Layer | Command | Covers |
|---|---|---|
| Core unit | `pnpm --filter @mrs/core test` | Parser positions, statement handlers, rules and scoring scenarios, rollout simulation, rehearsal SQL policy |
| API | `pnpm --filter @mrs/api test` | Repository contract (memory implementation) and the HTTP API via supertest on a fresh Nest app per test |
| E2E | `pnpm build && pnpm test:e2e` | Playwright at 1440 / 834 / 390: workbench tabs, project + schema import + migration flow, rollout editor, report exports, internal link check, invalid and unsupported SQL, destructive migration, API failure, 404, no horizontal scroll, axe accessibility in light and dark, skip link |

A future Postgres repository must pass `apps/api/tests/integration/repositories.contract.ts`. No test needs a database. Tests assert behaviour; none are skipped.
The e2e suite uses the sandbox's pre-installed Chromium and `--trace off`.
