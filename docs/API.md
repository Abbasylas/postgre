# API

Base path `/api`. Success: `{ "data": ..., "meta": ... }`. Failure: `{ "error": { "code", "message", "details?" } }`.
Mutations require same-origin (or no `Origin`). Lists accept `page`, `pageSize`, `q`.
With `AUTH_ENABLED=true` every route except the public ones needs a session (`401 UNAUTHENTICATED`) and returns only that user's data.
Rate limiting is per client address in four classes (read, write, heavy, auth); limits are per client address and, once signed in, per user; a limited request gets `429 RATE_LIMITED` with `Retry-After`, and every response carries `RateLimit-Limit` / `RateLimit-Remaining`.

| Method & path | Purpose |
|---|---|
| `GET /health` (public, never rate-limited) | Mode, database state, feature flags, limits, demo notice |
| `GET /me` (public) | `{ authEnabled, signupEnabled, user }`; `user` is null when signed out (demo mode reports the demo user) |
| `DELETE /me` | Permanently deletes the signed-in account and everything it owns. Body `{ password, confirm: "delete my account" }`; wrong password `422`; demo mode `400` |
| `POST /auth/sign-in/social`, `POST /auth/link-social`, `POST /auth/unlink-account`, `GET /auth/callback/google` | Google sign-in, linking from Settings and the OAuth callback (only when configured; `/me` reports `googleEnabled`, `user.hasPassword`, `user.providers`). `DELETE /me` takes no password for a Google-only account (fresh session, else `REAUTH_REQUIRED` 403) |
| `POST /auth/two-factor/enable`, `/auth/two-factor/verify-totp`, `/auth/two-factor/verify-backup-code`, `/auth/two-factor/disable` | Two-step verification (Better Auth plugin). `enable` and `disable` need the password; sign-in answers `{ twoFactorRedirect: true }` and sets no session until a code is verified |
| `POST /auth/sign-up/email`, `/auth/sign-in/email`, `/auth/sign-out`, `GET /auth/get-session` … | Better Auth (only when `AUTH_ENABLED=true`). Session is an HttpOnly cookie. These routes use Better Auth's own error shape `{ code, message }`, not the envelope |
| `GET /dashboard` | Totals, risk distribution, needs-attention, recent activity |
| `GET/POST /projects`, `GET/PATCH/DELETE /projects/:id` | Projects. Delete needs `?confirm=<exact name>` |
| `GET /schemas/examples`, `GET /examples/migrations` (public) | Bundled fixtures |
| `GET/POST /projects/:id/schemas`, `GET /projects/:id/schemas/:snapshotId` | Baseline snapshots (DDL import) |
| `GET/POST /projects/:id/app-versions`, `PATCH/DELETE /app-versions/:id` | Application versions and their queries |
| `GET/POST /projects/:id/migrations`, `GET/PATCH/DELETE /migrations/:id` | Migrations; a SQL edit appends an immutable version |
| `GET /migrations/:id/versions` | Version history |
| `GET/PUT /migrations/:id/rollout` | Rollout stages |
| `POST /migrations/:id/analyze` | Run the static analysis (parse only; nothing is executed) |
| `GET /migrations/:id/analysis` (+ `/diff`, `/risks`, `/dependencies`, `/rollback`, `/compat`) | Latest run or parts; `meta.stale` when the SQL or baseline changed |
| `GET /migrations/:id/report?format=html\|sql\|json` | Exports (HTML is print-styled) |
| `POST /sql/validate` (public) | Parse-only validation with line/column |
| `POST /migrations/:id/rehearse`, `GET /migrations/:id/rehearsals`, `GET /rehearsals/:id`, `POST /rehearsals/:id/cancel` | `rehearse` returns `202` and queues a run when rehearsals are enabled (`503 REHEARSAL_UNAVAILABLE` otherwise; `422 REHEARSAL_REFUSED` with `details.violations` when the policy refuses the SQL). The API never executes SQL; the worker does. Results (measured durations, locks first taken, SQLSTATE, comparison with the static prediction) are on the run |

Error codes: `BAD_REQUEST` (400), `UNAUTHENTICATED` (401), `FORBIDDEN_ORIGIN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `VALIDATION_FAILED` (422), `PARSE_ERROR` (422), `REHEARSAL_REFUSED` (422), `RATE_LIMITED` (429), `QUOTA_EXCEEDED` (429: projects or active rehearsals per user),
`DATABASE_UNAVAILABLE` (503), `REHEARSAL_UNAVAILABLE` (503), `INTERNAL`.
