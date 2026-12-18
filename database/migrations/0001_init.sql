-- Migration Rehearsal Studio: application schema, version 1.
-- Applied by `pnpm --filter @mrs/api db:migrate` (a small runner that records applied files in schema_migrations).
-- Every user-owned row is reachable from projects.owner_id; repositories enforce ownership on every query.
-- `seq` gives a deterministic tie-break for "newest first" ordering within the same timestamp.

CREATE TABLE projects (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq          bigint GENERATED ALWAYS AS IDENTITY,
  owner_id     uuid NOT NULL,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description  text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  pg_version   integer NOT NULL CHECK (pg_version BETWEEN 12 AND 18),
  environment  text NOT NULL CHECK (environment IN ('development','staging','production','other')),
  rule_config  jsonb NOT NULL DEFAULT '{}'::jsonb,
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX projects_owner_name_uq ON projects (owner_id, lower(name));
CREATE INDEX projects_owner_idx ON projects (owner_id, updated_at DESC, seq DESC);

CREATE TABLE schema_snapshots (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  source      text NOT NULL CHECK (source IN ('paste','upload','example','introspection')),
  raw_sql     text NOT NULL,
  model       jsonb NOT NULL,
  checksum    text NOT NULL,
  warnings    jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, version)
);

CREATE TABLE migrations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                 bigint GENERATED ALWAYS AS IDENTITY,
  project_id          uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name                text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN
    ('draft','analyzing','analyzed','analysis_failed','awaiting_rehearsal','rehearsing','rehearsal_passed','rehearsal_failed','cancelled')),
  current_version_id  uuid NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX migrations_project_name_uq ON migrations (project_id, lower(name));
CREATE INDEX migrations_project_idx ON migrations (project_id, updated_at DESC, seq DESC);

-- Immutable: rows are only ever inserted. Editing SQL appends a new version.
CREATE TABLE migration_versions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  migration_id     uuid NOT NULL REFERENCES migrations(id) ON DELETE CASCADE,
  version          integer NOT NULL,
  sql              text NOT NULL,
  -- Deferred: deleting a project cascades to snapshots and versions in an unspecified order; check at commit.
  base_snapshot_id uuid NOT NULL REFERENCES schema_snapshots(id) DEFERRABLE INITIALLY DEFERRED,
  rollout          jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by       uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (migration_id, version)
);
-- Both rows are created in one transaction, so the check is deferred to commit.
ALTER TABLE migrations ADD CONSTRAINT migrations_current_version_fk
  FOREIGN KEY (current_version_id) REFERENCES migration_versions(id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE app_versions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position    integer NOT NULL,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  note        text,
  queries     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX app_versions_project_name_uq ON app_versions (project_id, lower(name));

-- Immutable record of one static analysis. `result` is the real engine output.
CREATE TABLE analysis_runs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                   bigint GENERATED ALWAYS AS IDENTITY,
  migration_version_id  uuid NOT NULL REFERENCES migration_versions(id) ON DELETE CASCADE,
  status                text NOT NULL CHECK (status IN ('succeeded','failed')),
  engine_version        text NOT NULL,
  ruleset_version       text NOT NULL,
  rule_config           jsonb NOT NULL DEFAULT '{}'::jsonb,
  result                jsonb,
  compat                jsonb,
  error                 jsonb,
  started_at            timestamptz NOT NULL,
  finished_at           timestamptz NOT NULL
);
CREATE INDEX analysis_runs_version_idx ON analysis_runs (migration_version_id, started_at DESC, seq DESC);

-- Rehearsal jobs: written only by the rehearsal worker pipeline. Measurements are stored exactly as measured.
CREATE TABLE rehearsal_runs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                   bigint GENERATED ALWAYS AS IDENTITY,
  migration_version_id  uuid NOT NULL REFERENCES migration_versions(id) ON DELETE CASCADE,
  status                text NOT NULL CHECK (status IN ('queued','running','passed','failed','cancelled','error')),
  requested_by          uuid NOT NULL,
  cancel_requested_at   timestamptz,
  started_at            timestamptz,
  finished_at           timestamptz,
  duration_ms           integer,
  error                 jsonb,
  result                jsonb,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rehearsal_runs_queue_idx ON rehearsal_runs (created_at, seq) WHERE status = 'queued';

CREATE TABLE activity_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq           bigint GENERATED ALWAYS AS IDENTITY,
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_id      uuid NOT NULL,
  type          text NOT NULL,
  subject_type  text NOT NULL,
  subject_id    text NOT NULL,
  message       text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_project_idx ON activity_events (project_id, seq DESC);
