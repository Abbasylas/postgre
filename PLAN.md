# Migration Rehearsal Studio — Implementation Plan

Status: **Phases 1–4, 6 (static parts) and 7–8 complete; Phase 5 files written but not executed.**

> **Architecture update (supersedes the single-Next.js layout described below).** The repository is a pnpm workspace:
> `packages/core` (pure engine, `@mrs/core`), `apps/api` (NestJS) and `apps/web` (Next.js). The browser calls same-origin `/api/*`,
> which Next rewrites to NestJS; there are no Next route handlers. Where this document says `src/server` or Next route handlers,
> read the NestJS modules under `apps/api/src`. See `docs/ARCHITECTURE.md`.
> | Plan says | Now |
> |---|---|
> | `src/features/**`, `src/lib/sql/**` | `packages/core/src/**` (`@mrs/core/...`) |
> | `src/server/config.ts` | `apps/api/src/config.ts` |
> | `src/server/repositories/**` | `apps/api/src/repositories/**` |
> | `src/app/api/**` route handlers | NestJS controllers in `apps/api/src/<module>/` |
> | `src/app/**`, `src/components/**` | `apps/web/src/app/**`, `apps/web/src/components/**` |
> | `tests/unit`, `tests/integration` | `packages/core/tests/unit`, `apps/api/tests/integration`, `apps/web/tests/e2e` |
>
> Deferred until the owner authorizes database use: the Kysely/`pg` repositories, the rehearsal worker/queue/sandbox manager, Better Auth.
Read `AGENTS.md` (guardrails) and `docs/DESIGN.md` (visual spec) before writing code.

---

## 1. Audit of the existing project

### 1.1 Repository

`Abbasylas/postgre` was empty when the audit ran: no commits, no files, no branches besides the remote default.
Everything is built from scratch inside this repository.

### 1.2 The existing frontend

The existing frontend is a **Claude Design artifact**, "Migration Rehearsal Studio", owned by the user
(artifact slug `cee24bad-779d-4f98-ba4d-4f4b1a6088bf`, version `1796826505-e6fd`). It is a canvas with two boards:

| Board | What it is |
|---|---|
| `project/Main.dc.html` (≈85 KB) | An interactive single-file prototype with 5 screens: **landing**, **Overview**, **Rehearsal (run)**, **Compare**, **Runs**. |
| `project/System.dc.html` (≈27 KB) | The design system: colour ramp (light and dark), contrast table, type, and components. |

To re-read them, use the claude-artifacts MCP `read_file` tool with `paths: ["project/Main.dc.html","project/System.dc.html"]`.
They are reference material only. Never copy their hardcoded data into the app.

#### Screens and interactions in the prototype

| Screen | Contents | Status in the prototype |
|---|---|---|
| Landing | Pill header with nav (Studio / Compare / Runs, theme toggle, "Open the studio"); hero "Rehearse the migration before production does."; two rollout strips (Direct rename vs Staged rollout) as stage chips; SQLSTATE strip (42703, 23502, 55P03, NULL read); "How a rehearsal works" 01–04; dark "Meaningful checks" panel with 6 feature tiles; dark CTA; footer. | Static marketing copy. Chips navigate into run screens. |
| Overview | 256px sidebar (Overview, Rehearsal, Compare, Runs + "Replay mode / docker compose up" box); 6 stat tiles; "Checks per stage" stacked bar chart (passed grey, failed vermilion) with strategy pill tabs; Scenarios list (1 recorded, 3 "Planned"); Rollouts table. | **All numbers hardcoded** or derived from hardcoded fixtures. "Planned" scenarios do nothing. |
| Rehearsal (run) | Strategy tabs; **rollout timeline** (stage header pills, lanes for `title`/`summary` column state, migration op, lock, and one lane per app version); **operations matrix** (version × read/insert/update cells: Pass inset or Fail vermilion with SQLSTATE); **cross-version reads** matrix (writer × reader); **detail card** (SQLSTATE, message, hint, query with the failing identifier underlined in vermilion); migration SQL for the stage; **locks observed**. | Outcomes computed by a JS rules function (`opRes`, `crossRes`) over hand-written stage fixtures. Timings and lock durations are **fabricated sample values**. |
| Compare | Direct (light card) vs Staged (dark panel): big failed-cell count, stage chips, note; "Safer is not free" cost bars (lock time, duration); "Did it ever fail" fold-up table. | Hardcoded fixtures. |
| Runs | Filter pills (All / Has failures / All passed); recorded runs table; "Compare the two". | Two hardcoded runs. |

#### Hardcoded data and nonfunctional controls

- All data is in `data()`: three app versions with SQL, two strategies with stages, schema-state flags, lock modes, `blocked` ms and duration ms. **None of it is real.**
- Stat tiles such as "1 Scenarios recorded" and "10 Stages rehearsed" are literals.
- The "Planned" scenarios (NOT NULL, index, foreign key) are inert.
- "Open the recorded run", "docker compose up" and "Replay mode" describe a replay system that does not exist.
- There are no forms, no import, no editor and no persistence.

#### Architectural problems (prototype → app)

- It is a single component with string-built inline styles. Styling must move to tokens and Tailwind utilities.
- Domain logic (`opRes`) is mixed into rendering. Move it to a server-side service.
- The copy claims real execution ("against a real, throwaway database", "sampled every 25 ms"). The rewritten copy must be honest about demo mode.
- Fixed stage counts are assumed, such as the chart scale `/10`.

#### What is reused

- The **entire visual language**: tokens, typography, pill buttons, cards, dark panel, result cells, timeline lanes, hatching for locks, dashed and dotted "absent" states. See `docs/DESIGN.md`.
- **Layout patterns**: pill header, 256px sidebar collapsing to a horizontal scroller under 900px, card grid, matrix cells, the detail card with the underlined failing identifier, and the compare layout (light card vs dark panel).
- **The cross-version concept**: app versions, stages, matrices and the timeline. It becomes a real **static simulation** feature (§3.6).

---

## 2. Decisions (confirmed with the user)

| Topic | Decision |
|---|---|
| Concept | **Merge.** Static migration analysis is the core workflow. Cross-version rollout checks become a real feature: users register app versions with their queries, and the engine statically checks those queries against the schema at each rollout stage. Results are labelled *static simulation*. Live PostgreSQL rehearsal slots into the same views later. |
| Colour | **Monochrome + vermilion.** Critical and High are solid vermilion. Medium is a vermilion outline or wash. Low and Info are grey. Diff states use glyphs and border styles, never extra hues. |
| Density | **Two densities.** Spacious "studio" mode for the landing, dashboard and project pages. Compact "workbench" mode inside the migration workspace. |
| Workspace | **Tabbed + status rail.** A sticky header shows status, risk score and actions. A left workflow rail shows step state. Tabs: SQL · Findings · Diff · Schema map · Dependencies · Rollout · Rollback · Rehearsal · Report. |
| Deployment | **Self-hosted Node/Docker.** One long-running `next start` process plus a separate rehearsal worker process later. The demo store is a process-wide singleton. |
| Data access | **`pg` + Kysely**, always parameterised. Migrations are hand-written `.sql` files. No ORM sync or push commands exist. |
| SQL parser | **`libpg-query`**, the real PostgreSQL parser compiled to WASM, run server-side only. |
| Auth (future) | **Better Auth**, self-hosted. For now there is a `getActor()` seam that returns a demo actor, and every repository call is owner-scoped. |
| SQL editor | **CodeMirror 6**, lazy-loaded. |
| Landing | **A slim landing page at `/`**, rewritten honestly. "Open the studio" goes to `/dashboard`. |
| PDF | **Print-styled HTML** route plus the browser's Save as PDF. JSON and SQL downloads come from the API. |
| Tooling | **pnpm**, latest stable Next.js (App Router), React 19, TypeScript strict, Tailwind v4, Vitest, Playwright. |

Design research notes: refero.design is blocked by this environment's network allowlist and Mobbin needs a paid plan, so neither could be used. References that informed the plan: Vercel's dashboard (monochrome, colour means meaning, status over charts), Linear (quiet chrome, keyboard-first density), Supabase (one page template, many tools), and Atlas, Bytebase and Squawk (lint findings tied to statements, with a destructive-change review policy). Squawk's rule set is the model for the risk-rule catalogue in §3.5. React Flow's `DatabaseSchemaNode` with ELK layout is the model for the ER map.

---

## 3. Architecture

### 3.1 Stack and dependencies

| Package | Why |
|---|---|
| `next`, `react`, `react-dom`, `typescript` | Required stack. |
| `tailwindcss` v4, `@tailwindcss/postcss` | Styling. Tokens come from `docs/DESIGN.md` as CSS variables and `@theme`. |
| `geist` | Geist and Geist Mono via `next/font` (self-hosted, so no Google Fonts call at runtime). |
| `zod` | Runtime validation of every API input, the env config and repository outputs at boundaries. |
| `libpg-query` | The real PostgreSQL grammar. Server-only. Add it to `serverExternalPackages`. |
| `kysely`, `pg`, `@types/pg` | Future PostgreSQL repositories. **Imported dynamically, and only when `APP_MODE=postgres`**, so demo mode never loads a driver. |
| `@xyflow/react`, `elkjs` | ER diagram with zoom, pan, fit-view and auto layout. ELK runs in a Web Worker. |
| `@codemirror/state`, `view`, `commands`, `language`, `lang-sql`, `lint`, `search` | Editor with the PostgreSQL dialect, line numbers, undo/redo and lint gutter. |
| `sql-formatter` | The "Format" button (postgresql dialect, keeps comments). |
| `diff` (jsdiff) | Unified SQL diff between the baseline DDL and the proposed DDL, and between migration versions. |
| `radix-ui` (Dialog, AlertDialog, Tooltip, Tabs, DropdownMenu, Popover, Toggle Group) | Accessible primitives, styled with tokens. |
| `better-auth` | **Not installed yet.** Documented only. |
| dev: `vitest`, `@vitest/coverage-v8`, `@playwright/test`, `eslint` (flat, `eslint-config-next`), `prettier`, `@testing-library/react`, `jsdom` | Tests and quality gates. |

There is no chart library: the bar and stacked charts are hand-built SVG, as in the prototype. There is no state library: server data flows through RSC, and client state through React state plus URL search params.

### 3.2 Directory structure

```
src/
  app/
    page.tsx                         # landing
    (studio)/layout.tsx              # sidebar shell (studio density)
    (studio)/dashboard/page.tsx
    (studio)/projects/page.tsx
    (studio)/projects/[projectId]/page.tsx            # overview tab
    (studio)/projects/[projectId]/schemas/page.tsx
    (studio)/projects/[projectId]/schemas/[snapshotId]/page.tsx   # schema explorer + ER
    (studio)/projects/[projectId]/app-versions/page.tsx
    (studio)/projects/[projectId]/activity/page.tsx
    (studio)/projects/[projectId]/settings/page.tsx   # edit, archive, delete, risk-rule config
    (studio)/settings/page.tsx                        # mode, DB status, feature flags (read-only), theme
    (workbench)/migrations/[migrationId]/layout.tsx   # header + rail + tabs (workbench density)
    (workbench)/migrations/[migrationId]/{sql,findings,diff,map,dependencies,rollout,rollback,rehearsal,report}/page.tsx
    (workbench)/migrations/[migrationId]/compare/page.tsx       # ?from=&to= version compare
    migrations/[migrationId]/report/print/page.tsx              # print layout, no chrome
    api/...                                                     # see §3.8
    error.tsx, not-found.tsx, global-error.tsx, loading.tsx
  components/{shared,dashboard,projects,schema,migrations,rehearsal}/
  features/
    schema/        # SchemaModel types, DDL→model builder, introspection (prepared, disabled)
    analysis/      # pipeline, statement handlers registry, diff, rules, scoring, dependencies, static validation
    compat/        # cross-version static simulation (app queries vs staged schema)
    rollback/      # rollback planner
    rehearsal/     # executor interface, policy, segmenter, job queue, sandbox manager (disabled)
    reports/       # report assembly (JSON / SQL / HTML)
    projects/, migrations/   # application services (use repositories)
  server/
    config.ts      # zod-validated env, lazy, server-only
    actor.ts       # getActor() seam (demo actor now, Better Auth later)
    db/            # kysely factory (dynamic import), never touched in demo mode
    repositories/{types.ts,index.ts,memory/*,postgres/*}
    services/      # thin orchestration used by route handlers & server actions
    validators/    # zod schemas for API bodies & queries
    security/      # size limits, sql-policy (rehearsal allow/deny), error sanitizer
    http/          # response envelope, error → status mapping, pagination helpers
  lib/{sql,utils}/
  types/
  hooks/
database/
  migrations/0001_init.sql …    # NOT EXECUTED
  seeds/demo_seed.sql           # NOT EXECUTED
  introspection/schema_introspection.sql   # read-only catalog query (NOT EXECUTED)
fixtures/
  schemas/*.sql                 # example baseline schemas
  migrations/*.sql              # example migration scripts (§6)
  app-versions/*.json           # example app versions/queries for rollout demo
tests/{unit,integration,e2e,postgres}/   # postgres/ = prepared, skipped unless authorized
docs/
docker-compose.yml              # optional, NOT LAUNCHED
Dockerfile
```

Every module under `server/` and `features/*` that touches the parser or repositories starts with `import 'server-only'`.

### 3.3 Request flow

```
Client component ──fetch/Server Action──▶ Route handler (src/app/api/**/route.ts)
   └ zod-validate input (server/validators) → getActor() → service (server/services)
        → repositories (memory | postgres, chosen once in server/repositories/index.ts)
        → features/* pure domain logic (parse, model, diff, rules, score, rollback, compat)
   ◀ envelope { data, meta } | { error: { code, message, details? } } with correct status
```

- Server Components read through services directly. They do not call their own API over HTTP.
- Client mutations go through `fetch` to the Route Handlers, so one code path is used and tested. Server Actions are used only for simple form posts (create and edit project) and call the same services.
- The domain logic in `features/*` is **pure TypeScript with no I/O**. That makes it unit-testable and lets the worker reuse it.

### 3.4 Schema model and parsing

**`lib/sql/parse.ts`** wraps `libpg-query`:
- `parseSql(text, {pgVersion}) → { statements: ParsedStatement[] } | { error: { message, line, column, offset } }`.
- Each statement holds `{ index, node, kind, text, startOffset, endOffset, startLine, endLine }`, sliced using `stmt_location` and `stmt_len`.
- Size limits are enforced **before** parsing: `MAX_SQL_BYTES` (default 512 KB) and `MAX_STATEMENTS` (default 2,000). Content that is not UTF-8 or contains NUL bytes is rejected.
- Parse errors map the cursor position to line and column for the editor lint gutter.
- `pgVersion` selects the grammar when the package supports it. Otherwise it is documented in LIMITATIONS.

**`features/schema/model.ts`** defines an immutable, normalised `SchemaModel`:

```ts
SchemaModel { schemas: Record<name, SchemaNS> }
SchemaNS { tables, views, enums, sequences, indexes }   // keyed by lower-cased unquoted name or exact quoted name
Table { oid: StableId, name, columns: Column[], constraints: Constraint[] }
Column { oid, name, type: TypeRef{ name, mods, arrayDims }, nullable, default?: ExprText, identity?, generated? }
Constraint { oid, name, kind: 'p'|'u'|'f'|'c'|'x', columns, references?: {table, columns, onDelete, onUpdate}, expr?, notValid }
Index { oid, name, table, columns|expressions, unique, method, where?, concurrently? }
View { oid, name, sql, dependsOn: ColumnRef[] }  // refs resolved from the view's parsed query
```

- **Stable ids (`oid`)** are assigned when an object is created and kept across renames. That is how the diff tells an explicit `RENAME` from a drop plus an add.
- Identifier rules: unquoted identifiers are case-folded, quoted ones are preserved, and `search_path` defaults to `public`. `SET search_path` inside a script is honoured for subsequent statements.
- **One builder for both import and apply.** Baseline import is "apply the DDL statements to an empty model". This avoids maintaining two interpreters.

**Statement handler registry (`features/analysis/handlers/`)**: one file per AST node kind, sharing one interface:

```ts
interface StatementHandler<N> {
  kind: string;                          // e.g. 'AlterTableStmt'
  apply(model, node, ctx): HandlerResult // new model + ObjectChange[] (effects) + notes
  lockLevel(node, ctx): LockInfo         // documented PG lock mode + whether it rewrites/scans
}
HandlerResult = { model, effects: Effect[], status: 'applied'|'unsupported'|'error', message? }
```

Supported now: `CreateStmt`, `AlterTableStmt` (subcommands AddColumn, DropColumn, AlterColumnType, SetNotNull, DropNotNull, ColumnDefault, AddConstraint incl. NOT VALID, DropConstraint, ValidateConstraint, SetDefault), `RenameStmt` (table, column, constraint, index), `DropStmt` (table, index, view, type, sequence; CASCADE and RESTRICT), `IndexStmt` (incl. CONCURRENTLY, UNIQUE, partial), `CreateEnumStmt`, `AlterEnumStmt` (ADD VALUE), `CreateSeqStmt`, `AlterSeqStmt` (OWNED BY), `ViewStmt` (incl. OR REPLACE), `CreateSchemaStmt`, `TruncateStmt`, `CommentStmt` (no-op), `TransactionStmt`, `VariableSetStmt`, and DML (`InsertStmt`, `UpdateStmt`, `DeleteStmt`, which carry no schema effect but are risk-relevant).

Anything else returns `status: 'unsupported'`. That is recorded as an **indeterminate** finding (`GEN001`), shown in the UI with the statement, and counted in the risk score. It is never silently skipped.

If a statement references a missing object, it returns `status: 'error'` (finding `DP006`, "statement would fail"). The model continues with that statement treated as not applied.

### 3.5 Analysis pipeline (`features/analysis/pipeline.ts`)

```
analyze({ baselineSnapshot, migrationSql, pgVersion, ruleConfig, appVersions?, rolloutPlan? }) →
  1 parse migration                       (parse errors → status 'analysis_failed', still persisted)
  2 classify statements                   (kind, category: ddl|dml|tx|session|unsupported, lock info)
  3 apply sequentially to baseline model  (effects per statement, proposed SchemaModel)
  4 diff(baseline, proposed, effects)     (§3.5.1)
  5 dependency graph on both models       (§3.5.3)
  6 run rules → findings                  (§3.5.2)
  7 score                                 (§3.5.4)
  8 rollback plan                         (§3.7)
  9 static validation checks              (§3.9)
 10 compat simulation if rollout defined  (§3.6)
 → AnalysisResult { engineVersion, rulesetVersion, statements, proposedSchema, diff,
                    dependencies, findings, score, rollback, validations, compat?, limitations[] }
```

Results are **immutable** and stored per `migration_version`. Re-analysis creates a new `analysis_run`. Nothing is cached across runs.

#### 3.5.1 Diff

`diff(before, after, effects)` returns `ObjectChange[]` with kinds: `table.added|removed|renamed`, `column.added|removed|renamed|type_changed|default_changed|nullability_changed`, `constraint.added|removed`, `index.added|removed`, `fk.changed`, `view.added|removed|changed`, `enum.value_added`, `sequence.*`.

- Objects are matched by stable `oid`. Same oid with a different name means **renamed** (explicit). A different oid means removed plus added, even when names coincide (for example DROP then CREATE with the same name).
- Complexity is O(n) over objects using maps keyed by oid.
- The UI receives: a per-object change list, a summary of counts by kind, side-by-side table definitions, and a unified diff of a canonical DDL rendering of each model (`features/schema/render-ddl.ts`, deterministic ordering).

#### 3.5.2 Risk rules (configurable)

Each rule is a module `{ id, category, title, defaultSeverity, docsUrl?, evaluate(ctx): Finding[] }`. A project's `ruleConfig` can disable a rule or override its severity. That config is snapshotted into each analysis run.

Every finding carries: `ruleId, severity, category, object {kind,name}, statementIndex, sqlExcerpt, title, explanation, consequences, recommendation (safer SQL when possible), requiresDatabaseInfo: boolean, conditional: boolean, conditionText?`.

| ID | Rule | Default severity | Conditional on data? |
|---|---|---|---|
| **Data loss** ||||
| DL001 | DROP TABLE on an existing (baseline) table | critical | yes (if empty it is harmless) |
| DL002 | DROP COLUMN on an existing column | high | yes |
| DL003 | TRUNCATE | critical | yes |
| DL004 | Narrowing type change (varchar(n)↓, numeric(p,s)↓, text→varchar(n), bigint→int) | high | yes |
| DL005 | Type change with no implicit or assignment cast and no `USING`, or a lossy `USING` | high | yes |
| DL006 | UPDATE or DELETE without WHERE inside a migration | high | yes |
| DL007 | DROP … CASCADE (drops unseen dependents) | critical | no |
| **Data integrity** ||||
| DI001 | SET NOT NULL on an existing column (full scan; fails if NULLs exist) | medium | yes |
| DI002 | ADD COLUMN NOT NULL without DEFAULT on an existing table (fails when the table has rows) | high | yes |
| DI003 | ADD FOREIGN KEY without NOT VALID on an existing table | medium | yes |
| DI004 | Unique constraint or unique index on existing columns (duplicates make it fail) | medium | yes |
| DI005 | Dropping a PK, UNIQUE, FK or CHECK constraint | medium/high | no |
| DI006 | Primary key change | high | yes |
| DI007 | ADD CHECK without NOT VALID on an existing table | low | yes |
| DI008 | Literal default not compatible with the column type (static check) | medium | no |
| DI009 | Rename of a table or column (breaks running app versions; links to the Rollout tab) | high | no |
| **Performance and locking** ||||
| PL001 | CREATE INDEX without CONCURRENTLY on an existing table | medium | yes (table size) |
| PL002 | ALTER COLUMN TYPE that forces a table rewrite (e.g. int→bigint, varchar→text is safe) | high | yes |
| PL003 | ADD COLUMN with a volatile default (rewrite; non-volatile defaults are fast on PG ≥ 11) | medium | yes |
| PL004 | ACCESS EXCLUSIVE lock statement with no `lock_timeout` set earlier in the script | low | no |
| PL005 | CONCURRENTLY statement that cannot run inside a transaction block (script has BEGIN, or the migration runner wraps it) | high | no |
| PL006 | VACUUM FULL, CLUSTER, or REINDEX without CONCURRENTLY | high | yes |
| PL007 | Several ACCESS EXCLUSIVE statements in one transaction (locks held for the whole transaction) | medium | yes |
| PL008 | Constraint VALIDATE or FK add scans both tables | low | yes |
| **Dependencies** ||||
| DP001 | Drop or alter of a table referenced by FKs from other tables | high | no |
| DP002 | Drop of a column used by an index, constraint or view | high | no |
| DP003 | Type change or rename of a column used by a view (PG rejects the type change; a rename silently propagates) | high | no |
| DP004 | Drop of an enum, sequence or type still in use | high | no |
| DP005 | Breaking FK relationship (referenced columns or unique constraint removed) | high | no |
| DP006 | Statement references an object that does not exist (would fail at execution) | critical | no |
| **General** ||||
| GEN001 | Unsupported or indeterminate statement | medium (counted) | — |
| GEN002 | DO blocks, functions or procedures (cannot be analysed statically) | medium | — |
| INF001 | Additive change on a new table or nullable column (informational, "safe pattern") | info | — |

Rules are **version-aware**: `pgVersion` gates PL003 (PG 11 fast defaults), REINDEX CONCURRENTLY (PG ≥ 12), and the CHECK-NOT-VALID-then-SET-NOT-NULL recommendation (PG ≥ 12).

**Never fabricate statistics.** If a rule's impact depends on row counts or table size, it is marked `conditional: true` with text such as *"Impact depends on table size; no database statistics are available in demo mode."*

#### 3.5.3 Dependency graph

- Nodes: table, column, index, constraint, view, sequence, enum type.
- Edges: `fk(column→column)`, `index_on`, `constraint_on`, `view_uses(column)`, `column_uses_type`, `default_uses_sequence`, `sequence_owned_by`.
- Output: **direct impact** (objects touched by a statement), **indirect impact** (transitive closure over reverse edges), **dependency chains** (paths up to depth N for display), **invalidated relationships** (edges whose target disappears or changes type), and a **suggested execution order** (topological ordering of the migration's statements by object dependencies, flagged when the script's order differs).

#### 3.5.4 Risk score (heuristic, documented)

```
weights:    critical 40 · high 20 · medium 8 · low 2 · info 0
certainty:  definite × 1.0 · conditional × 0.6
unsupported/indeterminate statement: + 8 each (unknown ≠ safe)
score  = min(100, round(Σ weight × certainty))
floor: any critical finding  → score ≥ 80;  any high → score ≥ 50
bands: 0–19 Low · 20–49 Moderate · 50–79 High · 80–100 Critical
```

- The UI always shows the breakdown (which findings contributed how many points) and the label *"Heuristic — not a guarantee of safety."*
- The formula is versioned (`rulesetVersion`) and stored with each run.
- `docs/` explains it (ARCHITECTURE.md §Risk scoring).

### 3.6 Cross-version rollout simulation (merged prototype concept)

**Data:**
- **App versions** are per project, e.g. `v1 "reads title"`. Each has named queries (`read`, `insert`, `update`, or any custom name) written as SQL with `$n` params.
- **Rollout plan** is per migration version: an ordered list of **stages**. Each stage has `{ label, statementRange | none, activeAppVersions[] }`, and statement ranges partition the migration script. A default plan is created automatically: one stage per statement group, with all app versions active.

**Static simulation (`features/compat/`):** for each stage, apply that stage's statements to the model, then check every active version's queries against the resulting schema using the parsed AST:
- Referenced table or column missing → **fail, expected SQLSTATE 42703 or 42P01** (labelled *expected*, not observed).
- INSERT omitting a NOT NULL column with no default → **fail, expected 23502**.
- Type incompatibility of literal params is out of scope (it would be indeterminate).
- Cross-version: writer W inserts and reader R reads a column that W never writes → **"likely NULL read" (heuristic)**.
- Stages with an ACCESS EXCLUSIVE statement show a **lock lane** with the *documented lock mode only*, never durations.

**UI** (Rollout tab, reusing the prototype's timeline, operations matrix, cross-version matrix and detail card): every cell says "Expected" and the page carries a "Static simulation — no SQL executed" banner. The **Compare** view compares two migration versions (or two rollout plans) using the prototype's light-card-vs-dark-panel layout. The cost bars show only real quantities: number of lock-taking statements and number of stages. **Never show milliseconds unless they come from a real rehearsal.**

### 3.7 Rollback planner (`features/rollback/`)

For each effect, in reverse statement order:
- **Reversible with SQL:**
  - Add column → `DROP COLUMN` (warns that data written since is lost).
  - Create index → `DROP INDEX CONCURRENTLY`.
  - Add constraint → `DROP CONSTRAINT`.
  - Rename → rename back.
  - SET or DROP NOT NULL and SET or DROP DEFAULT → the inverse.
  - Create table → `DROP TABLE` (data since migration lost).
  - Create view or enum → drop.
- **Partially reversible:**
  - Type change: inverse `ALTER TYPE … USING`, flagged *may fail or lose precision*.
  - Enum `ADD VALUE` cannot be removed (manual).
- **Irreversible:** DROP TABLE, DROP COLUMN, TRUNCATE, DELETE, UPDATE, lossy type change. Output: `requiresBackup: true` and recovery guidance (backup or PITR, or a pre-migration snapshot, or a copy-table pattern). **It never claims re-creating an object restores data.**

The output is `{ feasibility: 'full'|'partial'|'none', steps: [{ order, sql?, kind, risk, note }], manualSteps[], warnings[] }`. The UI shows rollback SQL (copy and download), feasibility, risks and manual recovery steps. **Executing a rollback requires an explicit confirmation dialog, and is disabled anyway until rehearsals are authorized.**

### 3.8 API (Route Handlers)

All responses use the envelope `{ data, meta? }` or `{ error: { code, message, details? } }`.

| Status | Used for |
|---|---|
| 400 | Malformed input |
| 404 | Not found, or not owned (no existence leak) |
| 409 | Version conflict |
| 413 | Too large |
| 422 | Validation or parse error |
| 503 `REHEARSAL_UNAVAILABLE` / `DATABASE_UNAVAILABLE` | Disabled features |

Stack traces are never returned. Lists take `?page=&pageSize=` (max 100), `?q=`, `?status=`, `?environment=` and `?archived=`.

```
GET  /api/health                         # mode, db status (demo: "not configured"), flags, version
GET  /api/dashboard                      # derived stats + recent activity + risk distribution + history
GET|POST /api/projects
GET|PATCH|DELETE /api/projects/:id       # PATCH supports {archived:true}; DELETE requires ?confirm=<project name>
GET|POST /api/projects/:id/schemas       # POST: {source:'paste'|'upload'|'example', sql|exampleId}
GET  /api/projects/:id/schemas/:snapshotId
GET  /api/schemas/examples
GET|POST /api/projects/:id/app-versions ; PATCH|DELETE /api/app-versions/:id
GET|POST /api/projects/:id/migrations
GET|PATCH|DELETE /api/migrations/:id     # PATCH with new SQL creates a new immutable migration_version
GET  /api/migrations/:id/versions
POST /api/migrations/:id/analyze         # body {versionId?}; synchronous (pure CPU, bounded by limits)
GET  /api/migrations/:id/analysis        # latest (or ?runId=)
GET  /api/migrations/:id/diff | /risks | /dependencies | /rollback | /compat
PUT  /api/migrations/:id/rollout         # rollout plan for current version
POST /api/migrations/:id/rehearse        # demo: 503 REHEARSAL_UNAVAILABLE with explanation
GET  /api/migrations/:id/rehearsals ; GET /api/rehearsals/:id ; POST /api/rehearsals/:id/cancel
GET  /api/migrations/:id/report?format=json|sql|html
POST /api/sql/validate                   # stateless parse+classify for editor lint (no persistence)
```

### 3.9 Validation engine (`features/analysis/validate-static.ts`, `features/rehearsal/validate-db.ts`)

- **Static (works in demo mode):**
  - Expected tables, columns, constraints and indexes exist in the proposed model.
  - FK targets exist and are backed by a unique or PK constraint.
  - No unexpected changes: every diff entry is traceable to a statement effect.
  - Every statement parsed and applied.
- **Database-only (prepared, disabled):**
  - NULL violations: `SELECT count(*) … WHERE col IS NULL`.
  - Duplicates: `GROUP BY … HAVING count(*)>1`.
  - Orphaned FKs.
  - Row-count before and after.
  - Data-preservation checksums.

  These are generated as parameter-free catalogue queries against the **sandbox only**.
- Each result has `kind: 'static'|'database'` and the UI groups by kind. Database checks show "Requires a PostgreSQL rehearsal".

### 3.10 Repositories and modes

- `server/repositories/types.ts` defines interfaces: `ProjectRepository`, `SchemaSnapshotRepository`, `MigrationRepository` (migrations and versions), `AnalysisRepository`, `AppVersionRepository`, `RehearsalRepository`, `ActivityRepository`, and `StatsRepository` (aggregates for the dashboard).
- Every method takes `actor: Actor` (or `ownerId`) and enforces ownership.
- **Memory implementation:** a `globalThis`-pinned store (survives HMR), deep-cloned reads and writes (no shared mutable references), and the same semantics as Postgres (unique names per owner, immutability of versions and runs, cascade rules).
  - Seeded on first access by **running the fixtures through the real pipeline**. Results are not precomputed.
  - The UI shows a persistent **"Demo mode — data resets when the server restarts"** badge.
- **Postgres implementation:** Kysely and `pg`, parameterised only, hand-written row types in `server/db/types.ts` mirroring `database/migrations`.
- **Selection** (`server/repositories/index.ts`):
  - `APP_MODE=demo` → memory.
  - `APP_MODE=postgres` → Postgres. If `DATABASE_URL` is missing or the connection fails, it **throws `DATABASE_UNAVAILABLE`**. There is **no fallback to demo**.
  - The pool is created lazily on first request, never at build time.
- **Repository contract tests** (`tests/integration/repositories.contract.ts`) run against memory now and against Postgres later (skipped without authorization).

### 3.11 Configuration (`.env.example`)

```
APP_MODE=demo                       # demo | postgres
DATABASE_URL=                       # app persistence DB (postgres mode only)
REHEARSAL_DATABASE_URL=             # SEPARATE sandbox cluster admin URL (CREATEDB role, not superuser)
ENABLE_DATABASE_REHEARSALS=false
ENABLE_SCHEMA_INTROSPECTION=false
AUTH_ENABLED=false
BETTER_AUTH_SECRET=                 # future
MAX_SQL_BYTES=524288
MAX_STATEMENTS=2000
REHEARSAL_STATEMENT_TIMEOUT_MS=30000
REHEARSAL_LOCK_TIMEOUT_MS=5000
REHEARSAL_MAX_CONCURRENCY=1
```

No `NEXT_PUBLIC_*` secrets. `server/config.ts` is the only reader of `process.env`, uses `server-only`, and validates with zod lazily on first call. Feature flags reach the client only as booleans through `/api/health` or RSC props.

### 3.12 Application database schema (`database/migrations/0001_init.sql`, not executed)

Use relational tables, with JSONB only for variable analysis payloads. Every table has `created_at timestamptz not null default now()` and, where mutable, `updated_at`.

| Table | Key columns and constraints |
|---|---|
| `users` | `id uuid pk`, `email citext unique`, `name`. Better Auth tables (`session`, `account`, `verification`) are added by a later migration that matches its schema. |
| `projects` | `id uuid pk`, `owner_id fk users on delete cascade`, `name`, `description`, `pg_version smallint check (pg_version between 12 and 18)`, `environment text check in ('development','staging','production','other')`, `archived_at`, `rule_config jsonb not null default '{}'`, `unique(owner_id, lower(name))`, index `(owner_id, archived_at, updated_at desc)` |
| `database_connections` | `id`, `project_id fk cascade`, `label`, `host`, `port`, `database`, `username`, `secret_ref text` (**reference to an external secret, never plaintext**), `purpose check in ('introspection')`, `read_only bool not null default true` |
| `schema_snapshots` | `id`, `project_id fk cascade`, `version int`, `source check in ('paste','upload','example','introspection')`, `raw_sql text`, `model jsonb not null`, `checksum text`, `parse_warnings jsonb`, `unique(project_id, version)` |
| `migrations` | `id`, `project_id fk cascade`, `name`, `status check in (draft, analyzing, analyzed, analysis_failed, awaiting_rehearsal, rehearsing, rehearsal_passed, rehearsal_failed, cancelled)`, `current_version_id` (deferrable fk), `unique(project_id, lower(name))` |
| `migration_versions` | `id`, `migration_id fk cascade`, `version int`, `sql text not null`, `base_snapshot_id fk restrict`, `created_by`, `unique(migration_id, version)`. **Immutable:** no `updated_at`, and an update-blocking trigger. |
| `app_versions` / `app_queries` | `app_versions(id, project_id, name, note, position)`; `app_queries(id, app_version_id fk cascade, name, sql, unique(app_version_id, name))` |
| `rollout_stages` | `id`, `migration_version_id fk cascade`, `position`, `label`, `stmt_from int`, `stmt_to int`, `active_app_version_ids uuid[]`, `unique(migration_version_id, position)` |
| `analysis_runs` | `id`, `migration_version_id fk cascade`, `status check in ('running','succeeded','failed')`, `engine_version`, `ruleset_version`, `rule_config jsonb`, `risk_score smallint check 0..100`, `risk_band`, `statements jsonb`, `proposed_model jsonb`, `diff jsonb`, `dependencies jsonb`, `compat jsonb`, `limitations jsonb`, `error jsonb`, `started_at`, `finished_at`; index `(migration_version_id, started_at desc)` |
| `risk_findings` | `id`, `analysis_run_id fk cascade`, `rule_id`, `severity check in (info,low,medium,high,critical)`, `category`, `object_kind`, `object_name`, `statement_index int`, `title`, `explanation`, `consequences`, `recommendation`, `requires_db_info bool`, `conditional bool`; index `(analysis_run_id, severity)` |
| `rollback_plans` | `analysis_run_id pk/fk cascade`, `feasibility check in ('full','partial','none')`, `steps jsonb`, `manual_steps jsonb`, `warnings jsonb` |
| `rehearsal_runs` | `id`, `migration_version_id fk cascade`, `status check in (queued, running, passed, failed, cancelled, error)`, `sandbox_db_name`, `requested_by`, `cancel_requested_at`, `started_at`, `finished_at`, `duration_ms int` (**measured only**), `error jsonb` |
| `execution_logs` | `id bigserial`, `rehearsal_run_id fk cascade`, `seq int`, `statement_index`, `level`, `sqlstate char(5)`, `message`, `duration_ms`, `unique(rehearsal_run_id, seq)` |
| `validation_results` | `id`, `analysis_run_id` fk null, `rehearsal_run_id` fk null, `check (num_nonnulls(analysis_run_id, rehearsal_run_id) = 1)`, `check_id`, `kind check in ('static','database')`, `status check in ('passed','failed','skipped','error')`, `details jsonb` |
| `activity_events` | `id`, `project_id fk cascade`, `actor_id`, `type`, `subject_type`, `subject_id`, `payload jsonb`; index `(project_id, created_at desc)` |
| `jobs` | `id`, `type`, `payload jsonb`, `status`, `run_after`, `attempts`, `locked_at`, `locked_by`, `last_error`; partial index on `status='queued'` for `FOR UPDATE SKIP LOCKED` |

### 3.13 Rehearsal architecture (prepared, disabled)

- **Two clusters:** `DATABASE_URL` (app) and `REHEARSAL_DATABASE_URL` (sandbox). They are never the same host and database. `config.ts` refuses equal values and refuses `ENABLE_DATABASE_REHEARSALS=true` unless `REHEARSAL_DATABASE_URL` is set. The rehearsal host comes **only from env**, never from user input.
- **Job flow:**
  1. `POST /rehearse` → insert `rehearsal_runs(queued)` + `jobs` row → 202.
  2. A **separate worker process** (`src/worker/rehearsal-worker.ts`, its own docker-compose service, isolated network with access to the sandbox cluster only) claims a job with `SKIP LOCKED`.
  3. The UI polls `GET /api/rehearsals/:id`. A long-lived HTTP request is not needed.
- **Per run:**
  1. `CREATE DATABASE rh_<runid> TEMPLATE template0` using a role with `CREATEDB` only.
  2. Connect as a per-run `NOLOGIN`-granted, non-superuser role that owns only that DB.
  3. Apply the baseline, then optional synthetic seed (generated from the model, clearly labelled synthetic).
  4. Introspect, then run the migration segmented by the **segmenter**: statements that cannot run in a transaction block (`CREATE INDEX CONCURRENTLY`, `VACUUM`, `ALTER TYPE … ADD VALUE` on older PG) run in autocommit; the rest run in transactional chunks.
  5. Every session sets `statement_timeout`, `lock_timeout` and `idle_in_transaction_session_timeout`, and `application_name = 'rehearsal:<runid>'`.
  6. Capture logs, SQLSTATE and measured durations. Introspect again. Run DB validations. Attempt the rollback plan's reversible steps on a fresh copy if requested.
  7. `DROP DATABASE … WITH (FORCE)` in `finally`.
- **Cancellation:** set `cancel_requested_at`. The worker polls it and calls `pg_cancel_backend` on its own backend PID, then cleans up.
- **Policy (`server/security/sql-policy.ts`, defence in depth; the role's privileges are the primary boundary):**
  - Reject: `COPY … PROGRAM|TO/FROM file`, `CREATE EXTENSION` (except an allowlist such as `pgcrypto`, `citext`), `dblink*`, `postgres_fdw`/`CREATE SERVER`, `CREATE|ALTER ROLE`, `ALTER SYSTEM`, `LOAD`, `pg_read_file`/`pg_ls_dir`/`lo_import`/`lo_export`, `CREATE FUNCTION … LANGUAGE c` or untrusted languages, `SET ROLE`/`SET SESSION AUTHORIZATION`, `DO` blocks (configurable, off by default), and statements touching other databases.
  - Concurrency limit `REHEARSAL_MAX_CONCURRENCY`.
- **Demo mode:** the Rehearsal tab explains what a rehearsal would do, shows the segmenter's plan (which statements would run in or out of a transaction, which is static and real) and the disabled "Start rehearsal" button with the reason. **It never shows fake logs or results.**

### 3.14 Auth seam

- `getActor()` returns `{ id: DEMO_USER_ID, kind: 'demo' }` when `AUTH_ENABLED=false`.
- Later it reads the Better Auth session server-side and returns 401 when the session is missing.
- Every service takes an `actor`. Repositories filter by `owner_id`, and services check ownership on every by-id access, returning 404 for foreign resources.
- Mutations validate the `Origin` header (CSRF defence for cookie sessions later).
- There is no client-only route protection.

### 3.15 Security summary (details in SECURITY.md)

- User SQL is **data**. It is never interpolated into app queries, never executed in demo mode, and never executed at all except by the rehearsal worker against the sandbox once authorized.
- Size limits are enforced at the HTTP layer (`content-length` check plus streaming byte cap) and again in services.
- XSS: SQL and identifiers are rendered as text, there is no `dangerouslySetInnerHTML`, and the report HTML escapes everything. A CSP header is set in `next.config` (`default-src 'self'`, workers `blob:` for ELK, no inline scripts except Next's nonce).
- Uploaded files: `.sql` and `text/plain` only, size-capped, UTF-8 decoded server-side, comments treated as inert text.
- The error sanitizer maps exceptions to codes and logs details server-side only.

---

## 4. Frontend plan

See `docs/DESIGN.md` for tokens, components and the severity and diff visual language.

| Route | Key content |
|---|---|
| `/` | Slim landing with honest copy: hero, 4-step "how it works" (Import → Write → Analyse → Rehearse*), dark panel of capabilities (marking rehearsal as "requires PostgreSQL, coming when configured"), and a CTA to `/dashboard`. |
| `/dashboard` | Stat tiles (projects, analysed migrations, pending, high-risk, rehearsals passed and failed, the latter showing "—, requires PostgreSQL" in demo), risk-distribution bar (by band), recent activity feed, migration history table, DB connection status card. All derived from `/api/dashboard`. Skeleton, empty and error states. |
| `/projects` | Searchable and filterable list (env, archived, PG version), create dialog. |
| `/projects/[id]` | Overview: info, current schema version, migrations table with status and risk, quick actions. Tabs: Schemas (import via paste, upload or example; snapshot list) · App versions (queries editor) · Activity · Settings (edit, archive, delete with type-the-name confirmation, rule config toggles and severity overrides). |
| `/projects/[id]/schemas/[snapshotId]` | Schema explorer: ER map plus table list with column details. Shows parser warnings and unsupported features explicitly. |
| `/migrations/[id]/*` (workbench) | Header: name, version switcher, status pill, risk score donut and band, buttons (Analyse, Export ▾, Compare versions). Left rail: Schema ✓ · SQL ✓ · Validated · Analysed · Rehearsal (unavailable) · Report. |
| ↳ **SQL** | CodeMirror editor: PostgreSQL highlighting, line numbers, lint gutter from `/api/sql/validate` (debounced 400 ms), Format, Undo/Redo, Copy, Upload `.sql`, Download, "Save as new version", Validate, Analyse. Ctrl/Cmd+Enter analyses. Ctrl/Cmd+S saves a version. |
| ↳ **Findings** | Score breakdown card, filters (severity, category, conditional), finding list grouped by statement or by object, and a detail panel (explanation, consequences, safer alternative SQL with copy, "Needs database info" badge, link to the statement in the SQL tab). |
| ↳ **Diff** | Change summary counts; filters by change kind; per-object change list; side-by-side table definitions (before and after); unified DDL diff. |
| ↳ **Schema map** | React Flow ER of the proposed schema with diff styling (added, removed shown as a ghost, modified, renamed), search, table select highlighting relationships, collapse columns, fit view, auto layout (ELK worker), minimap on desktop, toggle "Before / After / Overlay". |
| ↳ **Dependencies** | Selected object → direct and indirect impact lists, chains, invalidated relationships, suggested statement order vs script order. |
| ↳ **Rollout** | Prototype timeline, ops matrix, cross-version matrix and detail card, all from static compat simulation, with a stage plan editor. |
| ↳ **Rollback** | Feasibility, ordered steps with SQL, irreversible operations with backup guidance, copy and download rollback SQL, and the "Execute rollback" button (disabled, with the reason). |
| ↳ **Rehearsal** | Unavailable explanation, segmentation plan, past runs list (empty in demo). |
| ↳ **Report** | Preview plus downloads: JSON, SQL bundle (migration + rollback + comments), Print or PDF. The header states the evidence type: "Static analysis + schema simulation" or "Includes PostgreSQL rehearsal results". |

**Performance:** CodeMirror, React Flow and ELK are `next/dynamic` with `ssr:false` and skeletons. ELK runs in a worker. The ER map virtualises columns when collapsed. The findings list is paginated or virtualised past 200 items. Server Components fetch data, and Client Components are leaf-level only.

**Mobile:** the editor stays usable (full-width, 14px mono, toolbar collapses into a menu). The ER map supports pinch-zoom and has a "List view" toggle. The workbench tabs become a horizontal scroller and the rail collapses into a status strip.

---

## 5. Implementation phases (each ends green: typecheck, lint and tests)

### Phase 2 — Backend foundation
1. **Spike first:** scaffold Next.js (`pnpm create next-app` with TS, App Router, Tailwind, ESLint, src dir), add `libpg-query`, and prove `parse()` works in a Route Handler under both `next dev` and `next build && next start` (set `serverExternalPackages: ['libpg-query']`). If Turbopack has trouble with the WASM, use webpack for build, and document it.
2. tsconfig `strict`, `noUncheckedIndexedAccess`; ESLint and Prettier; Vitest and Playwright configs; `pnpm` scripts: `dev build start lint typecheck test test:unit test:integration test:e2e format`.
3. `server/config.ts`, `server/actor.ts`, `server/http/*` (envelope, errors, pagination), `server/security/limits.ts`.
4. Domain types (`src/types`), zod validators, repository interfaces, memory repositories with the contract test suite.
5. Services and all API routes from §3.8 (analysis endpoints can initially return 501 until Phase 3 lands, but must be wired by the end of Phase 3).

### Phase 3 — Analysis engine (pure, test-first)
1. `lib/sql/parse.ts` and statement classification, with line/column errors.
2. `SchemaModel`, handler registry and every handler in §3.4, plus the DDL renderer.
3. Baseline import (`buildModelFromDdl`) with unsupported-feature reporting.
4. Diff (oid-based), dependency graph, rule modules (§3.5.2), scoring (§3.5.4), rollback planner, static validations, compat simulation.
5. Fixtures (§6) with golden tests asserting **behaviour** (e.g. "DROP TABLE referenced by FK yields DL001 and DP001"), not snapshots of whole objects.

### Phase 4 — Frontend integration
1. Tokens, fonts and theme (light, dark, system), `components/shared` (Button variants, Pill, Card, DarkPanel, ResultCell, SeverityBadge, DiffGlyph, Tabs, Dialog, ConfirmDialog, Tooltip with PostgreSQL glossary, Skeleton, EmptyState, ErrorState, DemoBanner, Toast).
2. Studio shell and landing, then dashboard, projects, project detail and tabs, schema import and explorer.
3. Workbench layout, then SQL editor, findings, diff, schema map, dependencies, rollout (port the prototype views), rollback, rehearsal (unavailable), report and print.
4. Error boundaries per segment, `loading.tsx` skeletons, keyboard navigation, focus management in dialogs.

### Phase 5 — Database preparation (no execution)
`database/migrations/0001_init.sql` (§3.12), `0002_better_auth.sql` placeholder documented, `database/seeds/demo_seed.sql`, `database/introspection/schema_introspection.sql` (read-only), `server/db/kysely.ts` (dynamic import, lazy pool), Postgres repositories implementing the same interfaces, `docker-compose.yml` (services: `app`, `app-db`, `sandbox-db`, `worker`, with networks separating `worker` + `sandbox-db` from `app-db`) and a `Dockerfile`. **Do not run any of it.**

### Phase 6 — Rehearsal architecture (disabled)
Segmenter (static, used in the demo UI), `sql-policy.ts` with tests, job queue repository (Postgres implementation plus a memory stub that always reports unavailable), worker entrypoint, sandbox manager, executor, DB validation query builders, cancellation. All guarded by `ENABLE_DATABASE_REHEARSALS` plus `APP_MODE=postgres`. Unit-test the policy and segmenter only.

### Phase 7 — Testing and refinement
`pnpm typecheck && pnpm lint && pnpm test && pnpm build`, then Playwright e2e on desktop (1440), tablet (834) and mobile (390, Pixel 7 or iPhone 14 profile) for the 12 flows in the brief §27, plus invalid SQL, unsupported statements, empty input, destructive migrations and an API failure (route-intercepted 500). Fix defects. Never weaken tests to pass.

### Phase 8 — Documentation and handover
README, AGENTS (update), ARCHITECTURE (incl. request flow, parsing, analysis, scoring formula, diff, repository selection), DATABASE (schema, app DB vs sandbox, **commands to run only after authorization**), API, SECURITY, TESTING, LIMITATIONS (supported operations matrix, unsupported features), `.env.example`. Final summary per brief §34.

---

## 6. Fixtures (all run through the real engine at seed time)

**Baseline schemas:** `ecommerce.sql` (users, products, orders, order_items, payments; FKs, unique, check, enum `order_status`, sequence, view `order_totals`, indexes) and `blog.sql` (articles with `title` NOT NULL, authors, comments; matches the prototype's rename scenario).

**Migrations:**

| # | Scenario | Expected engine behaviour (tests) |
|---|---|---|
| 01 | Add nullable column | INF001, score low, rollback full |
| 02 | Rename `articles.title → summary` (+ app versions v1/v2/v3) | DI009; rollout shows v1 expected 42703 at the rename stage; rollback renames back |
| 03 | Drop `users` (referenced by `orders.user_id`) | DP006 or DP001 (RESTRICT would fail), DL001; rollback none |
| 04 | `SET NOT NULL` on `users.phone` | DI001 conditional |
| 05 | `orders.total integer → numeric(12,2)` and `→ smallint` | PL002; DL004 for the narrowing one; DP003 if used by the view |
| 06 | Add unique constraint on `users.email_lower` | DI004 conditional |
| 07 | `CREATE INDEX` vs `CREATE INDEX CONCURRENTLY` inside `BEGIN` | PL001; PL005 |
| 08 | Drop FK `order_items_order_id_fkey` | DI005, DP005 |
| 09 | Split `users` into `users` + `user_profiles` (create, backfill UPDATE, drop columns) | DL002, DL006, rollback partial |
| 10 | Mixed safe and dangerous script with an unsupported `CREATE FUNCTION` and a `DO` block | GEN001/GEN002 counted in score; others found |
| 11 | Staged expand/contract rename (the prototype's staged rollout) | rollout passes every stage |

---

## 7. Commands that require the user's explicit authorization (do not run)

```bash
docker compose up -d app-db sandbox-db
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/0001_init.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seeds/demo_seed.sql   # optional
pnpm test:postgres                                                        # prepared PG integration tests
# then set APP_MODE=postgres, ENABLE_DATABASE_REHEARSALS=true, start worker:
docker compose up -d worker
```

## 8. Known risks and mitigations

| Risk | Mitigation |
|---|---|
| WASM parser bundling in Next.js | Phase 2 spike first; `serverExternalPackages`; webpack fallback. |
| Statically "simulated" results mistaken for real ones | Mandatory labels ("Expected", "Static simulation", "Heuristic"), no ms or durations without a rehearsal, report evidence header. |
| Large schemas slow the ER map | ELK in a worker, collapsed columns, list-view fallback, input caps. |
| Rule false positives | Per-project rule config, `conditional` marker, recommendation text, versioned ruleset. |
| In-memory store under multiple processes | Single-process self-hosted deployment documented; never deploy demo mode behind multiple replicas. |
