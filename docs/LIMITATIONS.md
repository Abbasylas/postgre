# Limitations

- **No SQL is executed.** Locks are the documented mode per operation; durations, row counts and table sizes are never produced.
- **Risk score is a heuristic**, not a guarantee of safety. "No findings" does not mean safe.
- **Unsupported SQL is indeterminate**, not safe: e.g. `CREATE EXTENSION`, `LISTEN`, functions and triggers bodies are not analysed.
- **Rollout simulation** checks application queries against the modelled schema (column and table existence, nullability, type); it does not plan queries or see ORMs/dynamic SQL. Cross-version write/read checks are labelled heuristic.
- **Schema model** covers tables, columns, constraints, indexes, views, enums, sequences. Partitioning, inheritance, RLS, triggers, domains, extensions and privileges are not modelled.
- **Postgres mode and rehearsals** are not implemented until database use is authorized (see `DATABASE.md`).
- **Auth** is a single demo actor until Better Auth is added.
- PDF export is print-styled HTML (browser Print → Save as PDF).
