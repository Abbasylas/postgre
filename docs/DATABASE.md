# Database

**Nothing in this repository creates, connects to or migrates a database.** The app starts, builds and passes all tests without one.
The files below are written but have never been executed.

| File | Purpose |
|---|---|
| `database/migrations/0001_init.sql` | Application schema (projects, snapshots, migrations, immutable versions, app versions, analysis runs, rehearsal runs, activity) |
| `database/migrations/0002_auth_placeholder.sql` | Placeholder: Better Auth generates its own tables |
| `database/seeds/demo_seed.sql` | Optional sample row for Postgres mode (demo mode needs no seed) |
| `database/introspection/schema_introspection.sql` | Read-only catalog queries for the optional introspection feature |
| `docker-compose.yml`, `Dockerfile` | Two clusters (application and a separate disposable rehearsal sandbox) and the two app processes |

## What is not implemented yet

The Kysely/`pg` repository implementation (`apps/api/src/repositories/postgres`) is intentionally absent: it can only be verified against a
real database via `repositories.contract.ts`, and running one is forbidden until you authorize it. Until then `APP_MODE=postgres` returns
`DATABASE_UNAVAILABLE`.

## Setup — run ONLY after you explicitly authorize database work

```bash
export APP_DB_USER=...  APP_DB_PASSWORD=...        # you choose these; none are provided
docker compose up -d app-db
psql "postgres://$APP_DB_USER:$APP_DB_PASSWORD@127.0.0.1:5432/studio" -f database/migrations/0001_init.sql
# optional sample row:
psql "postgres://..." -f database/seeds/demo_seed.sql
# rehearsal sandbox (separate cluster, CREATEDB role, never the application database):
export SANDBOX_DB_USER=... SANDBOX_DB_PASSWORD=...
docker compose --profile rehearsal up -d sandbox-db
# then set APP_MODE=postgres DATABASE_URL=... REHEARSAL_DATABASE_URL=... ENABLE_DATABASE_REHEARSALS=true
```
