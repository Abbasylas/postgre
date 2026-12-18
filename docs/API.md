# API

Base path `/api`. Success: `{ "data": ..., "meta": ... }`. Failure: `{ "error": { "code", "message", "details?" } }`.
Mutations require same-origin (or no `Origin`). Lists accept `page`, `pageSize`, `q`.

| Method & path | Purpose |
|---|---|
| `GET /health` (public) | Mode, database state, feature flags, limits, demo notice |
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

Error codes: `BAD_REQUEST` (400), `UNAUTHENTICATED` (401), `FORBIDDEN_ORIGIN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `VALIDATION_FAILED` (422), `PARSE_ERROR` (422), `REHEARSAL_REFUSED` (422),
`DATABASE_UNAVAILABLE` (503), `REHEARSAL_UNAVAILABLE` (503), `INTERNAL`.
