# Security

- **User SQL is untrusted data.** It is parsed by `libpg-query` (WASM) and modelled; it is never executed in the app process nor interpolated into application queries. Comments and string contents are inert.
- **Rehearsal worker:** only it may execute SQL, only on the separate sandbox cluster, only with `ENABLE_DATABASE_REHEARSALS=true` in postgres mode.
  `sql-policy.ts` refuses transaction control, roles, extensions, `ALTER SYSTEM`, `COPY`, foreign servers, file/network/sleep functions, and any statement kind not on its allow-list.
- **Accounts (Better Auth, email + password):** `AUTH_ENABLED=true` (requires `APP_MODE=postgres`, a ≥32-character `BETTER_AUTH_SECRET` and `PUBLIC_URL`; the API refuses to start otherwise and names the variable, never its value).
  Passwords are hashed by Better Auth (scrypt) and are 10–128 characters. The session is an HttpOnly, SameSite=Lax cookie (`Secure` when `PUBLIC_URL` is https), 7 days, refreshed daily. User ids are uuids stored in `projects.owner_id`.
  **Two-step verification** (TOTP authenticator app + 10 single-use backup codes) is available to every user in Settings: enrolment only completes after a valid code, the secret and backup codes are stored encrypted, sign-in creates no session until the second factor passes, failed attempts are rate limited (5/min) and lock the account after repeated failures (Better Auth's `accountLockout`), and turning it off needs the password.
  **Account deletion** (`DELETE /api/me`, Settings → Delete account) needs the password and a typed phrase, then removes the user, their sessions and every project, schema, migration, analysis and rehearsal result they own. Better Auth's own `/delete-user` route is not exposed (it accepts a fresh session without the password). Deleting runs project cleanup first, then the user; if the second step failed the data would already be gone, and the request can be retried.
  Auth POSTs must carry an Origin equal to `PUBLIC_URL` (Better Auth alone only checks when a cookie is present, which leaves login-CSRF open). Sign-in and sign-up have their own per-address limits.
- **Ownership:** every repository call takes the actor and filters by owner; foreign ids behave as not found (verified in the HTTP tests and against real Better Auth sessions on PostgreSQL). The demo actor exists only when auth is off.
- **Rate limiting and quotas:** in-process fixed windows (read 300, write 60, heavy 12, auth 10 per minute by default). First per client address, before authentication, so anonymous floods never reach the database; with accounts on that address ceiling is `RATE_LIMIT_IP_FACTOR` (default 5) times the base for routes that need a session, and public routes stay at 1x. Then per signed-in user (by id) at the base budget, so users behind one NAT or office address are not throttled together. `TRUST_PROXY_HOPS` says how many proxies to believe in `X-Forwarded-For` (0 ignores it, so a client cannot choose its bucket). Per user: `MAX_PROJECTS_PER_USER`, `REHEARSAL_MAX_ACTIVE_PER_USER`.
- **Content-Security-Policy:** `apps/web/src/proxy.ts` sends a per-request nonce policy: scripts only from this origin or with the nonce (`'strict-dynamic'`, no `'unsafe-inline'`, no `'unsafe-eval'` in production), no external hosts, no framing, `form-action`/`base-uri` pinned. Styles keep `'unsafe-inline'` (React `style=""` attributes and CodeMirror/React Flow cannot carry nonces). Plus `nosniff`, COOP/CORP same-origin, `X-Frame-Options`, HSTS when the TLS proxy reports https. An end-to-end test loads every page and the workbench tabs and asserts zero violations, and that an injected inline script and handler do not run.
- **CSRF:** `SameOriginGuard` rejects cross-origin mutations (it trusts `x-forwarded-host`, so the proxy must set it, as Next does).
- **Limits:** request body, SQL bytes and statement count are capped (`MAX_SQL_BYTES`, `MAX_STATEMENTS`); oversize → 413.
- **Errors:** a global filter returns a stable envelope with no stack traces or SQL internals.
- **Reports:** HTML is escaped and carries a strict CSP meta; SQL is never rendered unescaped. Web sets baseline security headers.
- **Secrets:** never `NEXT_PUBLIC_*`; only `apps/api/src/config.ts` reads the environment. No credentials are committed or invented.

## Remaining considerations

- **Email addresses are not verified** (no mail server is configured) and there is **no password reset**: a user who loses both password and authenticator cannot recover the account. Anyone can register unless `AUTH_ALLOW_SIGNUP=false`. Add an email provider (verification, reset) before opening registration widely.
- **Rate limits are per process.** Several API instances each enforce their own budget; use a shared limiter at the proxy for a global cap.
- **Deleted accounts are removed from the database only.** Backups taken earlier still contain them.
- **Styles are not nonce-protected** (see CSP above).
- **Sandbox isolation is only as good as the deployment.** The compose file isolates the sandbox on an internal network with memory, CPU, pid, tmpfs-size and temp-file limits and a restricted role (all verified in pieces; the compose file itself was validated with `docker compose config` but never started here). It is still a shared PostgreSQL server running untrusted SQL: for hostile traffic put it on a dedicated, disposable host and keep PostgreSQL patched.
- 
dependency auditing in CI; audit of the WASM parser's resource use on adversarial input (size/statement caps mitigate this).
