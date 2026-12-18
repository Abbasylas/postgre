# Deployment (Docker)

**Status:** `docker compose config` validates both the base stack and the `rehearsal` profile. Nothing has been built or started from these files
(no Docker daemon was available while writing them), so expect to iterate on the first `docker compose up --build`.
The pieces they rely on were verified separately against throwaway local PostgreSQL 16: migrations, Better Auth, the rehearsal worker and the
sandbox role/limits in `docker/sandbox/init-sandbox.sql` (see `DATABASE.md`).

## Topology

```
 internet ── TLS reverse proxy (yours) ──► web :3000  ──► api :4000 ──► app-db
                                             │  edge+backend   │ backend      ▲
                                             │                 └──────────────┤
                                                                  worker ─────┘   (backend)
                                                                     │ sandbox
                                                                     ▼
                                                                sandbox-db  (runs untrusted migration SQL)
```

| Network | `internal` | Members | Why |
|---|---|---|---|
| `edge` | no | `web` | The only service with a route to the outside, and the only published port (`127.0.0.1:3000` by default) |
| `backend` | **yes** | `web`, `api`, `app-db`, `migrate`, `worker` | No egress: a compromised API cannot call out |
| `sandbox` | **yes** | `worker`, `sandbox-db` | The database that executes user SQL cannot reach the app database, the API or the internet |

`api`, `app-db` and `sandbox-db` publish no ports. Only `worker` is on both `backend` and `sandbox`; it reads the job queue from `app-db` and drives
`sandbox-db` over the `sandbox` network, and never executes user SQL itself. The API never receives the sandbox URL or password.

## Resource and privilege limits

Every service: `cap_drop: ALL` (the two Postgres images add back only the five capabilities their entrypoint needs), `no-new-privileges`, read-only
root filesystem with small tmpfs scratch areas, `init`, log rotation, `nofile` ulimit, and memory / CPU / pid limits.

| Service | Memory | CPUs | PIDs | Notes |
|---|---|---|---|---|
| `web` | 512 MB | 1.0 | 128 | `.next/cache` on a 64 MB tmpfs |
| `api` | 512 MB | 1.0 | 128 | |
| `app-db` | 768 MB | 1.0 | 200 | Named volume; 40 connections |
| `worker` | 256 MB | 0.5 | 64 | |
| `sandbox-db` | 1280 MB | 1.5 | 128 | Data on a **512 MB tmpfs** (RAM, vanishes with the container; the cap is the disk quota), 24 connections, no parallel workers, `fsync` off |

Inside the sandbox cluster the worker connects only as `rehearsal` (created by `docker/sandbox/init-sandbox.sql` on first start): not a superuser,
no role or replication rights, 8 connections, `temp_file_limit` 256 MB, statement timeout 60 s, lock timeout 5 s, idle-in-transaction timeout 30 s,
no parallel workers, and no other role can connect to the maintenance database. Those settings are server-enforced; the migration SQL cannot raise them.
The worker adds its own, tighter per-run timeouts (`REHEARSAL_STATEMENT_TIMEOUT_MS`, `REHEARSAL_LOCK_TIMEOUT_MS`) and the SQL policy refuses scripts that try to change settings.

## First start

```bash
cp .env.compose.example .env && chmod 600 .env
# fill in: PUBLIC_URL, BETTER_AUTH_SECRET, APP_DB_PASSWORD (and for rehearsals SANDBOX_ADMIN_PASSWORD, SANDBOX_REHEARSAL_PASSWORD)
# generate each secret with:  openssl rand -hex 32     (hex only: they are embedded in connection URLs)

docker compose up -d --build                         # web, api, app-db; `migrate` runs once and must succeed first
docker compose --profile rehearsal up -d --build     # + sandbox-db and the worker; also set ENABLE_DATABASE_REHEARSALS=true in .env
docker compose ps                                    # all healthy?
docker compose logs migrate                          # "applied 0001_init", "0002_auth", "0003_two_factor", "migrations up to date"
```

Then open `PUBLIC_URL`, create an account, import a schema. Put a TLS-terminating reverse proxy in front (the compose file publishes plain HTTP on loopback).
Set `TRUST_PROXY_HOPS=2` when that proxy sets `X-Forwarded-For` (Next.js is the first hop), and have it set `X-Forwarded-Proto: https` so the web app sends HSTS.
Make sure the proxy overwrites, not appends to, a client-supplied `X-Forwarded-For`.

## Things to check on the first real run

1. `docker compose logs api` shows the API listening and `/api/health` healthy; `web` becomes healthy (it needs the API first).
2. Next.js with a read-only root filesystem: if `web` fails writing somewhere other than `.next/cache` or `/tmp`, add that path as a tmpfs.
3. The `NEXT` `API_URL` build arg is baked into the image (`http://api:4000`); rebuild if you rename the service.
4. Images are tagged, not pinned by digest; pin digests for reproducible builds. The image still contains dev dependencies (not pruned).
5. Sandbox: from the worker container confirm `sandbox-db` is reachable and from `sandbox-db` that `app-db` is not
   (`docker compose exec sandbox-db getent hosts app-db` should print nothing).
6. Backups: only `app-db-data` is persistent. The sandbox is disposable by design.

## Operating notes

- Updating: `git pull && docker compose up -d --build` (the one-shot `migrate` service applies new migrations before `api` starts).
- Closing registration: set `AUTH_ALLOW_SIGNUP=false` and `docker compose up -d api`.
- Rate limits and quotas are environment variables (see `.env.compose.example`). They are per API process.

## Google sign-in (optional)

1. Google Cloud console → APIs & Services → **OAuth consent screen**: user type External, app name, support email; scopes `openid`, `email`, `profile` only; **publish to production** (in "Testing" only listed test users can sign in).
2. **Credentials → Create credentials → OAuth client ID → Web application**.
   - Authorized JavaScript origin: your `PUBLIC_URL` (e.g. `https://studio.example.com`).
   - Authorized redirect URI: `${PUBLIC_URL}/api/auth/callback/google` (exact, https in production).
3. Put the client id and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (both or neither; server-side only; `AUTH_ENABLED=true` required) and restart the api.
4. The api needs outbound HTTPS to `oauth2.googleapis.com` (token exchange; the browser itself talks to `accounts.google.com`). The `backend` network is `internal`, so `docker-compose.yml` puts the api on a second, non-internal `egress` network for this. If you do not use Google, remove `egress` from the api's `networks:` and it has no route out. To narrow egress further, restrict it at your host firewall to Google's API hosts.
