import { nameParts, type Ast } from "../../lib/sql/ast";
import type { ParsedStatement } from "../../lib/sql/parse";

/**
 * Pre-flight policy for the (future, disabled-by-default) rehearsal worker.
 *
 * User SQL is untrusted. Even inside a disposable database on a sandbox cluster, some statements escape
 * the sandbox (server-side files, other databases, roles, transaction control, network calls). This module
 * decides — statically, without executing anything — whether a script may be handed to the worker.
 * It is a deny-list plus an "unknown ⇒ refuse" rule: a statement kind that is not on the allow-list is refused,
 * so new PostgreSQL syntax can never become executable by accident.
 */

/** DDL/DML kinds a rehearsal may run inside its own disposable database. */
const ALLOWED_KINDS = new Set([
  "CreateStmt", "AlterTableStmt", "DropStmt", "RenameStmt", "IndexStmt", "ViewStmt", "CreateSeqStmt", "AlterSeqStmt", "CreateEnumStmt", "AlterEnumStmt",
  "CommentStmt", "CreateSchemaStmt", "AlterObjectSchemaStmt", "AlterOwnerStmt", "CreateTableAsStmt", "TruncateStmt", "ReindexStmt",
  "InsertStmt", "UpdateStmt", "DeleteStmt", "SelectStmt", "AnalyzeStmt", "VacuumStmt", "CreateDomainStmt", "AlterDomainStmt", "CompositeTypeStmt",
  "DefineStmt", "CreateTrigStmt", "RuleStmt", "GrantStmt", "AlterTableMoveAllStmt", "CreatePolicyStmt", "AlterPolicyStmt", "RefreshMatViewStmt", "CreateStatsStmt",
]);

/** Functions that read the server, other databases, or the network, or that block the worker. */
const DENIED_FUNCTIONS = new Set([
  "pg_read_file", "pg_read_binary_file", "pg_ls_dir", "pg_stat_file", "pg_ls_logdir", "pg_ls_waldir", "lo_import", "lo_export", "lo_from_bytea",
  "pg_terminate_backend", "pg_cancel_backend", "pg_reload_conf", "pg_rotate_logfile", "pg_switch_wal", "pg_create_restore_point",
  "set_config", "dblink", "dblink_connect", "dblink_exec", "dblink_send_query", "copy_from_program", "pg_sleep", "pg_sleep_for", "pg_sleep_until",
  "pg_advisory_lock", "pg_advisory_xact_lock", "pg_try_advisory_lock", "query_to_xml", "pg_notify", "current_setting",
]);

export interface PolicyViolation {
  statement: number;
  line: number;
  code: "STATEMENT_NOT_ALLOWED" | "FUNCTION_NOT_ALLOWED" | "COPY_NOT_ALLOWED" | "GRANT_NOT_ALLOWED";
  message: string;
}

export interface PolicyResult {
  allowed: boolean;
  violations: PolicyViolation[];
}

function* walk(node: Ast): Generator<Ast> {
  if (Array.isArray(node)) {
    for (const n of node) yield* walk(n);
  } else if (node && typeof node === "object") {
    yield node;
    for (const v of Object.values(node)) yield* walk(v);
  }
}

export function checkRehearsalPolicy(statements: ParsedStatement[]): PolicyResult {
  const violations: PolicyViolation[] = [];
  for (const s of statements) {
    const at = { statement: s.index, line: s.startLine };
    if (!ALLOWED_KINDS.has(s.kind)) {
      violations.push({ ...at, code: s.kind === "CopyStmt" ? "COPY_NOT_ALLOWED" : "STATEMENT_NOT_ALLOWED", message: `${s.kind} is not permitted in a rehearsal (transaction control, roles, extensions, server settings, foreign servers and COPY are refused).` });
      continue;
    }
    for (const n of walk(s.node)) {
      const fc = n.FuncCall;
      if (fc) {
        const parts = nameParts(fc.funcname);
        const fn = (parts[parts.length - 1] ?? "").toLowerCase();
        if (DENIED_FUNCTIONS.has(fn)) violations.push({ ...at, code: "FUNCTION_NOT_ALLOWED", message: `Function ${fn}() is not permitted in a rehearsal.` });
      }
    }
  }
  return { allowed: violations.length === 0, violations };
}
