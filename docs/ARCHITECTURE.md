# Architecture

```
Browser ──/api/*──▶ Next.js (rewrite) ──▶ NestJS (:4000) ──▶ repositories ──▶ memory (demo) | PostgreSQL (later)
Server Components ───────────────────────▶ NestJS (HTTP, same API)               │
                                                                                 └▶ @mrs/core (pure engine)
```

- **`@mrs/core`** is pure TypeScript: no I/O, no Nest, no Next. It is built to `dist/` (CJS) and consumed as `@mrs/core/...`.
- **NestJS** controllers are thin: zod pipe → `@CurrentActor()` → service → `ok(data, meta)` envelope. A global exception
  filter maps everything to `{ error: { code, message, details? } }` without stack traces. Global guards: `SameOriginGuard`
  (rejects cross-origin mutations) then `ActorGuard` (`@Public()` skips it). Providers use explicit `@Inject(Class)`.
- **Repositories** are interface-first (`apps/api/src/repositories/types.ts`). Every implementation must pass
  `tests/integration/repositories.contract.ts`. Every call takes the actor and enforces ownership; another owner's resource behaves as "not found".
- **Modes:** `APP_MODE=demo` (default) uses in-memory repositories seeded by running the real engine over the fixtures.
  `APP_MODE=postgres` currently reports `DATABASE_UNAVAILABLE`; it never falls back to demo.
- **Engine:** parse → per-statement handlers emit *effects* on a cloned schema model → rules, lock table, diff (by stable object id, so RENAME ≠ drop+add),
  dependency graph, rollback planner, risk score (a heuristic) and the rollout simulation (app versions × stages).
  A statement is `applied`, `unsupported` or `error`; unsupported statements produce an explicit *indeterminate* finding and are never treated as safe.
- **Web:** server pages read through the same HTTP API as the browser (`loadApi`); mutations use `api()` + `useAction()`.
  The workbench is a tabbed client component with a status rail. The schema map (React Flow + ELK) and the SQL editor (CodeMirror 6) are dynamically imported.
- **Rehearsal (opt-in):** `packages/core/src/features/rehearsal/sql-policy.ts` statically refuses scripts that could escape a sandbox.
  The API only validates and enqueues (`REHEARSAL_UNAVAILABLE` unless enabled). `apps/api/src/rehearsal/` holds the queue, executor and worker, a separate
  process against a separate sandbox cluster. Results are stored in `rehearsal_runs.result` and compared with the static prediction.
