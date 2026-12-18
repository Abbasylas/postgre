# Limitations

- **Static analysis never executes SQL.** Its locks are the documented mode per operation. Only the opt-in rehearsal worker executes SQL, on a sandbox cluster, and its timings come from an *empty* database: they do not predict production duration. Row counts and table sizes are never produced.
- **Risk score is a heuristic**, not a guarantee of safety. "No findings" does not mean safe.
- **Unsupported SQL is indeterminate**, not safe: e.g. `CREATE EXTENSION`, `LISTEN`, functions and triggers bodies are not analysed.
- **Rollout simulation** checks application queries against the modelled schema (column and table existence, nullability, type); it does not plan queries or see ORMs/dynamic SQL. Cross-version write/read checks are labelled heuristic.
- **Schema model** covers tables, columns, constraints, indexes, views, enums, sequences. Partitioning, inheritance, RLS, triggers, domains, extensions and privileges are not modelled.
- **Rehearsals** run the baseline DDL only (no data, extensions, roles or `COPY`); statements outside the policy allow-list are refused, not simulated. Verified on PostgreSQL 16 only. Docker files, the seed and introspection SQL are unexecuted (see `DATABASE.md`).
- **Google sign-in** is verified only against a mocked Google (token endpoint stubbed, unsigned id_token) with real Better Auth and PostgreSQL. The real round trip needs your Google Cloud OAuth client and has not been run. An existing email + password account must connect Google from Settings; signing in with Google first gives "account not linked" until then (deliberate, see `SECURITY.md`).
- **Accounts** use unverified email + password with optional TOTP two-step verification and self-service deletion. There is no email verification or password reset (no mail provider); see `SECURITY.md`. With auth off there is a single shared demo actor.
- PDF export is print-styled HTML (browser Print → Save as PDF).
