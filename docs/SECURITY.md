# Security

- **User SQL is untrusted data.** It is parsed by `libpg-query` (WASM) and modelled; it is never executed in the app process nor interpolated into application queries. Comments and string contents are inert.
- **Rehearsal worker:** only it may execute SQL, only on the separate sandbox cluster, only with `ENABLE_DATABASE_REHEARSALS=true` in postgres mode.
  `sql-policy.ts` refuses transaction control, roles, extensions, `ALTER SYSTEM`, `COPY`, foreign servers, file/network/sleep functions, and any statement kind not on its allow-list.
- **Ownership:** every repository call takes the actor and filters by owner; foreign ids behave as not found. Auth is a seam (`apps/api/src/actor.ts`); `AUTH_ENABLED=true` is refused until Better Auth is wired.
- **CSRF:** `SameOriginGuard` rejects cross-origin mutations (it trusts `x-forwarded-host`, so the proxy must set it, as Next does).
- **Limits:** request body, SQL bytes and statement count are capped (`MAX_SQL_BYTES`, `MAX_STATEMENTS`); oversize → 413.
- **Errors:** a global filter returns a stable envelope with no stack traces or SQL internals.
- **Reports:** HTML is escaped and carries a strict CSP meta; SQL is never rendered unescaped. Web sets baseline security headers.
- **Secrets:** never `NEXT_PUBLIC_*`; only `apps/api/src/config.ts` reads the environment. No credentials are committed or invented.

## Remaining considerations

Real authentication and per-tenant authorization; rate limiting (put the API behind a reverse proxy that limits); a Content-Security-Policy for the app itself
(the SQL editor and React Flow need style allowances); sandbox cluster hardening beyond what is verified (the role is non-superuser and the worker refuses a sandbox that shares the app database's host:port; network isolation and OS resource limits are deployment concerns, and rehearsal of untrusted SQL should still run on a dedicated, disposable host);
dependency auditing in CI; audit of the WASM parser's resource use on adversarial input (size/statement caps mitigate this).
