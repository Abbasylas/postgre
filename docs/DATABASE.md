# Database

The app starts, builds and passes all default tests **without any database** (`APP_MODE=demo`, the default). Nothing connects to a database at import time or during `next build`.
Postgres mode, the migration runner and the rehearsal worker exist and were verified against **throwaway local PostgreSQL 16 clusters** (authorized by the owner for that purpose). Those clusters are not part of the repository.

| File | Purpose |
|---|---|
| `database/migrations/0001_init.sql` | Application schema (projects, snapshots, migrations, immutable versions, app versions, analysis runs, rehearsal runs, activity) |
| `database/migrations/0002_auth_placeholder.sql` | Placeholder: Better Auth generates its own tables |
| `database/seeds/demo_seed.sql` | Optional sample row for Postgres mode (demo mode needs no seed) |
| `database/introspection/schema_introspection.sql` | Read-only catalog queries for the optional introspection feature |
| `docker-compose.yml`, `Dockerfile` | Two clusters (application and a separate disposable rehearsal sandbox) and the two app processes |

## Verification status (what was and was not run)

| Item | Status |
|---|---|
| `0001_init.sql`, `0002_auth_placeholder.sql` | Applied with `db:migrate` to a throwaway PG16 |
| Postgres repositories vs `repositories.contract.ts` | 14/14 passing on PG16 |
| Rehearsal executor, queue and worker vs a separate sandbox cluster | Passing (see `TESTING.md`) |
| `APP_MODE=postgres` end to end (API + worker + web in a browser) | Verified: passed rehearsal, policy refusal, no leftover databases |
| Wrong password / unmigrated DB / unreachable host | `503 DATABASE_UNAVAILABLE`; `/api/health` stays up; nothing leaked |
| `docker-compose.yml`, `Dockerfile` | **Not executed** (no Docker in the verification environment) |
| `database/seeds/demo_seed.sql`, `database/introspection/*` | **Not executed** |
| Better Auth tables / migration command | **Not run** |

## How Postgres mode works

- `APP_MODE=postgres` requires `DATABASE_URL`. The pool opens lazily on first request, checks `select 1` and that migration `0001_init` is recorded.
  Any failure becomes a generic `DATABASE_UNAVAILABLE`. It never falls back to demo.
- Every query is parameterized (Kysely). Ownership is enforced through `projects.owner_id` joins.
- Rehearsal requests are queued in `rehearsal_runs` (`FOR UPDATE SKIP LOCKED`; stale `running` rows recovered after 15 minutes). The API never executes SQL.
- The **worker** (`apps/api/src/rehearsal`) refuses to start unless `APP_MODE=postgres`, `ENABLE_DATABASE_REHEARSALS=true`, both URLs are set and the sandbox
  host:port differs from the application database. Per run it creates a disposable `mrs_reh_<hex>` database on the **sandbox** cluster
  (non-superuser `CREATEDB` role), applies the baseline DDL, runs the migration statement by statement inside one transaction that is rolled back,
  records measured duration, SQLSTATE and the relation locks each statement first took (`pg_locks`), introspects the catalog, compares it with the
  static prediction, and always drops the database. Statement, lock and idle-in-transaction timeouts apply.
- Scripts first pass an allow-list policy (`sql-policy.ts`): transaction control, `COPY`, roles, extensions, server settings, foreign servers and dangerous
  functions are refused with `REHEARSAL_REFUSED` before anything is queued, and again in the worker.
- Timings come from an **empty** database: they show whether statements run and which locks they take, not production duration.

## Setup commands

Choose your own credentials; none are provided or committed.

```bash
# 1. Application cluster and database (any PostgreSQL 15+; docker shown, not executed here)
export APP_DB_USER=...  APP_DB_PASSWORD=...
docker compose up -d app-db
export DATABASE_URL="postgres://$APP_DB_USER:$APP_DB_PASSWORD@127.0.0.1:5432/studio"

# 2. Apply migrations (idempotent; one transaction per file; recorded in schema_migrations)
pnpm --filter @mrs/api db:migrate

# 3. Run the app in Postgres mode
APP_MODE=postgres pnpm dev

# 4. Optional: rehearsal sandbox (separate cluster, non-superuser CREATEDB role)
export SANDBOX_DB_USER=... SANDBOX_DB_PASSWORD=...
docker compose --profile rehearsal up -d sandbox-db
export REHEARSAL_DATABASE_URL="postgres://$SANDBOX_DB_USER:$SANDBOX_DB_PASSWORD@127.0.0.1:5433/postgres"
ENABLE_DATABASE_REHEARSALS=true APP_MODE=postgres pnpm --filter @mrs/api worker     # dev
# production: pnpm --filter @mrs/api build && node apps/api/dist/rehearsal/main.js

# 5. Database test suites (use a database whose name ends in _test: it is TRUNCATEd)
export TEST_DATABASE_URL=postgres://.../studio_test TEST_SANDBOX_URL=postgres://.../postgres
pnpm --filter @mrs/api test:postgres
```

The sandbox `rehearsal` role must be `LOGIN CREATEDB NOSUPERUSER`; create it on the sandbox cluster only.
