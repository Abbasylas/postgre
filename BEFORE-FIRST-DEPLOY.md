# Before the first deploy: what is needed from you

Everything below needs a human (you), an account, a domain or a decision. None of it can be done from the code or the coding sandbox. Tick items off in order. Details and commands: `docs/DEPLOYMENT.md`.

## Honest status
- The app, API, worker and Postgres code are tested on throwaway local PostgreSQL 16 and in a browser.
- **The Docker stack has never been built or started.** `docker compose config` validates it; nothing more. Expect small first-run fixes (see section 6).
- **Google sign-in was tested only against a mocked Google.** The real round trip is unproven.

## 1. A server and a domain (required)
- [ ] A Linux host with Docker and Docker Compose v2. Suggested minimum: 2 vCPU, 4 GB RAM, 20 GB disk (the stack's memory limits add up to about 3.5 GB with rehearsals on).
- [ ] A domain or subdomain pointing at it, e.g. `studio.example.com`. This exact origin becomes `PUBLIC_URL`.
- [ ] A TLS-terminating reverse proxy in front (Caddy, nginx, Traefik or your cloud load balancer). The compose file publishes plain HTTP on `127.0.0.1:3000` only. The proxy must:
  - serve HTTPS with a valid certificate;
  - set `X-Forwarded-Proto: https` (so HSTS and Secure cookies work);
  - **overwrite, not append to,** any client-supplied `X-Forwarded-For`.
- [ ] Firewall: expose only 80/443 to the world. Do not expose the web port, Postgres or the API.

## 2. Secrets you generate yourself (required)
Create `.env` from the template and lock it down:

```bash
cp .env.compose.example .env && chmod 600 .env
openssl rand -hex 32     # run once per secret below; hex only (they are placed inside connection URLs)
```

- [ ] `PUBLIC_URL` = `https://<your domain>` (exact origin, no trailing slash)
- [ ] `BETTER_AUTH_SECRET` (32+ chars). **Never change it later** or existing sessions and encrypted OAuth/2FA data become unreadable.
- [ ] `APP_DB_PASSWORD`
- [ ] `SANDBOX_ADMIN_PASSWORD` and `SANDBOX_REHEARSAL_PASSWORD` (only if you enable rehearsals)
- [ ] `TRUST_PROXY_HOPS=2` (Next.js + your TLS proxy)
- [ ] Decide `AUTH_ALLOW_SIGNUP`: `true` while you create your account, then `false` if this is private.
- [ ] Keep `.env` out of git (it is ignored) and store a copy in your password manager.

## 3. Decide rehearsals (optional, off by default)
- [ ] Do you want real database rehearsals? If yes: set `ENABLE_DATABASE_REHEARSALS=true` and start with `--profile rehearsal`. User SQL then runs in a disposable database on the separate sandbox cluster, never in the app process or the app database.
- [ ] If no: leave it off. The app still gives static analysis, labelled as such.
- [ ] If yes, check the limits in `.env` (`REHEARSAL_STATEMENT_TIMEOUT_MS`, `REHEARSAL_LOCK_TIMEOUT_MS`, `REHEARSAL_MAX_ACTIVE_PER_USER`) and the sandbox memory/CPU caps in `docker-compose.yml` fit your host.

## 4. Google sign-in (optional; skip if you only want email + password)
- [ ] Google Cloud Console → APIs & Services → **OAuth consent screen**: External, app name, support email, scopes `openid`, `email`, `profile` only. **Publish to production** (in "Testing" only listed test users can sign in).
- [ ] Credentials → Create credentials → **OAuth client ID → Web application**:
  - Authorized JavaScript origin: your `PUBLIC_URL`
  - Authorized redirect URI: `${PUBLIC_URL}/api/auth/callback/google` (exact, https)
- [ ] Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`. Set both or neither (the app refuses to start with half).
- [ ] Network: the api reaches `oauth2.googleapis.com` through the `egress` network in `docker-compose.yml`. If you do not use Google, delete `egress` from the api's `networks:` so it has no route out.
- [ ] After the first deploy, test the real flow: sign up with email + password, Settings → Connect Google, sign out, "Continue with Google". Existing password accounts must connect Google from Settings first (deliberate; see `docs/SECURITY.md`).

## 5. Things the app does NOT provide yet (decide whether you can live without them)
- [ ] **Email verification and password reset.** No mail provider is wired. A user who forgets their password cannot recover the account by email. Needs: a provider (Resend, Postmark, SES, SMTP) and a sender domain with SPF/DKIM. Until then, keep signup closed or accept manual recovery.
- [ ] **Backups.** Only `app-db-data` is persistent. Set up scheduled `pg_dump` (or volume snapshots) and test a restore. The sandbox database is disposable by design.
- [ ] **Multi-instance rate limits.** The limiter is in-process. Run one api instance, or add a shared store before scaling out.
- [ ] **Monitoring and log shipping.** Nothing is configured. Decide where logs go and who gets alerted.
- [ ] **Live-database introspection is intentionally not built.** Users paste or upload SQL only.

## 6. First run (you, on the server)
```bash
docker compose up -d --build                        # web, api, app-db; one-shot `migrate` must succeed first
docker compose --profile rehearsal up -d --build    # only if rehearsals are on
docker compose ps                                   # everything healthy?
docker compose logs migrate                         # 0001_init, 0002_auth, 0003_two_factor, "migrations up to date"
```
Then check, in this order (also listed in `docs/DEPLOYMENT.md`):
- [ ] `api` healthy at `/api/health`; `web` healthy.
- [ ] Open `PUBLIC_URL`, create an account, import a schema, open the workbench.
- [ ] If `web` fails writing to its read-only filesystem, add that path as a tmpfs.
- [ ] Sandbox isolation: `docker compose exec sandbox-db getent hosts app-db` prints nothing.
- [ ] Browser devtools: no CSP violations; session cookie is `HttpOnly; Secure; SameSite=Lax`.
- [ ] Optional hardening: pin image digests; prune dev dependencies from the images.

## 7. Legal and housekeeping (yours to decide)
- [ ] Privacy policy and terms if other people will sign up (the app stores names, emails, hashed passwords, and the SQL schemas users submit).
- [ ] A contact address for security reports.
- [ ] Review `docs/SECURITY.md` ("Remaining considerations") and `docs/LIMITATIONS.md` once, so you know what is and is not promised.

## When something is unclear
Point your coding agent at `docs/AGENT-MAP.md` first; it lists decisions, file locations and test commands so nothing has to be searched for.
