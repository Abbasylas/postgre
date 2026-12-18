import type { Effect } from "@/features/analysis/effects";
import { classifyTypeChange } from "@/features/analysis/type-change";
import { renderColumn, renderConstraint, renderIndex, renderTable } from "@/features/schema/render-ddl";

const q = (s: string): string => (/^[a-z_][a-z0-9_$]*$/.test(s) ? s : `"${s}"`);
const tn = (key: string): string => q(key.startsWith("public.") ? key.slice(7) : key.replace(".", "."));

export type StepKind = "reversible" | "reversible_with_data_loss" | "partial" | "irreversible" | "manual";

export interface RollbackStep {
  /** Position in the recommended rollback order (1 = first). */
  order: number;
  /** Migration statement this step undoes (0-based). */
  forStatement: number;
  kind: StepKind;
  description: string;
  /** SQL to run. For `irreversible` steps this restores structure only, never data. */
  sql?: string;
  warning?: string;
  /** True when the step needs a backup, snapshot or other recovery source outside this tool. */
  requiresBackup?: boolean;
}

export interface RollbackPlan {
  /** full: every change can be undone; partial: some steps are lossy or manual; none: nothing can restore the original state. */
  feasibility: "full" | "partial" | "none";
  steps: RollbackStep[];
  /** Operations that destroyed information; undoing them needs a backup. */
  irreversible: { statement: number; description: string }[];
  manualSteps: string[];
  warnings: string[];
  requiresBackup: boolean;
  /** Rollback SQL in the recommended order (comments mark manual and irreversible steps). */
  sql: string;
}

type Draft = Omit<RollbackStep, "order">;

function undo(e: Effect): Draft[] {
  const s = e.stmt;
  switch (e.kind) {
    case "table.create":
      return [{ forStatement: s, kind: "reversible_with_data_loss", description: `Drop ${e.table} (created by this migration)`, sql: `DROP TABLE ${tn(e.table)};`, warning: "Rows written to the table since the migration are lost." }];
    case "table.drop":
      return [{ forStatement: s, kind: "irreversible", requiresBackup: true, description: `Table ${e.table} and its data were destroyed`, sql: `-- STRUCTURE ONLY. This recreates an empty table; the rows are NOT restored.\n${renderTable(e.snapshot)}`, warning: "Recreating the table does not restore its data. Restore from a backup or point-in-time recovery taken before the migration." }];
    case "table.rename":
      return [{ forStatement: s, kind: "reversible", description: `Rename ${e.to} back to ${e.from}`, sql: `ALTER TABLE ${tn(`${e.table.split(".")[0]}.${e.to}`)} RENAME TO ${q(e.from)};` }];
    case "table.truncate":
      return [{ forStatement: s, kind: "irreversible", requiresBackup: true, description: `Rows of ${e.table} were deleted by TRUNCATE`, warning: "TRUNCATE cannot be undone after commit. Restore the rows from a backup." }];
    case "column.add":
      return [{ forStatement: s, kind: "reversible_with_data_loss", description: `Drop column ${e.column.name} (added by this migration)`, sql: `ALTER TABLE ${tn(e.table)} DROP COLUMN ${q(e.column.name)};`, warning: "Values written to the column since the migration are lost." }];
    case "column.drop":
      return [{ forStatement: s, kind: "irreversible", requiresBackup: true, description: `Column ${e.column.name} and its values were destroyed`, sql: `-- STRUCTURE ONLY. Existing rows get NULL (or the default); the old values are NOT restored.\nALTER TABLE ${tn(e.table)} ADD COLUMN ${renderColumn({ ...e.column, nullable: true })};`, warning: "Re-adding the column does not bring back its data. Restore the values from a backup." }];
    case "column.rename":
      return [{ forStatement: s, kind: "reversible", description: `Rename ${e.to} back to ${e.from}`, sql: `ALTER TABLE ${tn(e.table)} RENAME COLUMN ${q(e.to)} TO ${q(e.from)};`, warning: "Application versions deployed against the new name will fail after the rollback." }];
    case "column.type": {
      const cls = classifyTypeChange(e.from, e.to, Boolean(e.using));
      const lossy = cls === "narrowing" || cls === "lossy_conversion" || cls === "unknown";
      return [{ forStatement: s, kind: lossy ? "partial" : "reversible", requiresBackup: lossy, description: `Change ${e.column} back from ${e.to} to ${e.from}`, sql: `ALTER TABLE ${tn(e.table)} ALTER COLUMN ${q(e.column)} TYPE ${e.from} USING ${q(e.column)}::${e.from};`, warning: lossy ? "The forward conversion may have changed or truncated values; reversing the type does not restore the original values. This is another full table rewrite." : "Another full table rewrite under ACCESS EXCLUSIVE." }];
    }
    case "column.notnull":
      return [{ forStatement: s, kind: "reversible", description: `${e.value ? "Drop" : "Restore"} NOT NULL on ${e.column}`, sql: `ALTER TABLE ${tn(e.table)} ALTER COLUMN ${q(e.column)} ${e.value ? "DROP NOT NULL" : "SET NOT NULL"};`, warning: e.value ? undefined : "Fails if NULLs were written since the migration." }];
    case "column.default":
      return [{ forStatement: s, kind: "reversible", description: `Restore default of ${e.column}`, sql: e.from === undefined ? `ALTER TABLE ${tn(e.table)} ALTER COLUMN ${q(e.column)} DROP DEFAULT;` : `ALTER TABLE ${tn(e.table)} ALTER COLUMN ${q(e.column)} SET DEFAULT ${e.from};` }];
    case "constraint.add":
      return [{ forStatement: s, kind: "reversible", description: `Drop constraint ${e.constraint.name}`, sql: `ALTER TABLE ${tn(e.table)} DROP CONSTRAINT ${q(e.constraint.name)};` }];
    case "constraint.drop":
      return [{ forStatement: s, kind: "partial", description: `Re-add constraint ${e.constraint.name}`, sql: `ALTER TABLE ${tn(e.table)} ADD ${renderConstraint({ ...e.constraint, notValid: e.constraint.kind === "f" || e.constraint.kind === "c" ? true : e.constraint.notValid })};${e.cascaded.length ? `\n-- Also removed by CASCADE and must be re-created: ${e.cascaded.map((c) => c.name).join(", ")}` : ""}`, warning: "Rows written while the constraint was absent may violate it; foreign/check constraints are re-added NOT VALID for that reason. Unique and primary keys fail if duplicates exist." }];
    case "constraint.validate":
      return [{ forStatement: s, kind: "manual", description: `Constraint ${e.constraint.name} was validated`, warning: "Validation is not reversible, and does not need to be." }];
    case "constraint.rename":
      return [{ forStatement: s, kind: "reversible", description: `Rename constraint ${e.to} back to ${e.from}`, sql: `ALTER TABLE ${tn(e.table)} RENAME CONSTRAINT ${q(e.to)} TO ${q(e.from)};` }];
    case "index.create":
      return [{ forStatement: s, kind: "reversible", description: `Drop index ${e.index.name}`, sql: `DROP INDEX ${e.concurrently ? "CONCURRENTLY " : ""}${tn(`${e.index.schema}.${e.index.name}`)};` }];
    case "index.drop":
      return [{ forStatement: s, kind: "reversible", description: `Rebuild index ${e.index.name}`, sql: renderIndex(e.index).replace(/^CREATE (UNIQUE )?INDEX/, "CREATE $1INDEX CONCURRENTLY"), warning: "Rebuilding takes time proportional to table size." }];
    case "index.rename":
      return [{ forStatement: s, kind: "reversible", description: `Rename index ${e.to} back to ${e.from}`, sql: `ALTER INDEX ${q(e.to)} RENAME TO ${q(e.from)};` }];
    case "view.create":
      return [e.replaced
        ? { forStatement: s, kind: "reversible", description: `Restore previous definition of view ${e.view.name}`, sql: `${e.replaced.sql.replace(/^CREATE (OR REPLACE )?VIEW/i, "CREATE OR REPLACE VIEW").replace(/;+\s*$/, "")};` }
        : { forStatement: s, kind: "reversible", description: `Drop view ${e.view.name}`, sql: `DROP VIEW ${tn(`${e.view.schema}.${e.view.name}`)};` }];
    case "view.drop":
      return [{ forStatement: s, kind: "reversible", description: `Recreate view ${e.view.name}`, sql: `${e.view.sql.replace(/;+\s*$/, "")};` }];
    case "enum.create":
      return [{ forStatement: s, kind: "reversible", description: `Drop type ${e.enum.name}`, sql: `DROP TYPE ${tn(`${e.enum.schema}.${e.enum.name}`)};` }];
    case "enum.addValue":
      return [{ forStatement: s, kind: "manual", description: `Enum value '${e.value}' cannot be removed`, warning: "PostgreSQL has no ALTER TYPE … DROP VALUE. Removing a value means creating a new type, converting columns, and dropping the old type.", requiresBackup: false }];
    case "enum.drop":
      return [{ forStatement: s, kind: "partial", description: `Recreate type ${e.enum.name}`, sql: `CREATE TYPE ${tn(`${e.enum.schema}.${e.enum.name}`)} AS ENUM (${e.enum.values.map((v) => `'${v.replace(/'/g, "''")}'`).join(", ")});`, warning: "Columns that used this type must be restored separately." }];
    case "sequence.create":
      return [{ forStatement: s, kind: "reversible", description: `Drop sequence ${e.sequence.name}`, sql: `DROP SEQUENCE ${tn(`${e.sequence.schema}.${e.sequence.name}`)};` }];
    case "sequence.drop":
      return [{ forStatement: s, kind: "partial", description: `Recreate sequence ${e.sequence.name}`, sql: `CREATE SEQUENCE ${tn(`${e.sequence.schema}.${e.sequence.name}`)};`, warning: "The sequence's current value is lost; set it with setval()." }];
    case "schema.create":
      return [{ forStatement: s, kind: "reversible", description: `Drop schema ${e.schema}`, sql: `DROP SCHEMA ${q(e.schema)};` }];
    case "dml":
      return e.op === "insert"
        ? [{ forStatement: s, kind: "manual", description: `Rows inserted into ${e.table ?? "a table"}`, warning: "Delete exactly the inserted rows; this tool cannot know which they are." }]
        : [{ forStatement: s, kind: "irreversible", requiresBackup: true, description: `${e.op === "update" ? "Previous values" : "Deleted rows"} of ${e.table ?? "a table"} were overwritten`, warning: "Data changes are not reversible by SQL alone. Restore from a backup or a copy taken before the migration." }];
    default:
      return [];
  }
}

/** Builds an ordered rollback plan: effects are undone in reverse order of the migration. */
export function planRollback(effects: Effect[], opts: { dependencyOrderNote?: boolean } = {}): RollbackPlan {
  void opts;
  const drafts = [...effects].reverse().flatMap(undo);
  const steps: RollbackStep[] = drafts.map((d, i) => ({ ...d, order: i + 1 }));
  const irreversible = steps.filter((s) => s.kind === "irreversible").map((s) => ({ statement: s.forStatement, description: s.description }));
  const manualSteps = steps.filter((s) => s.kind === "manual").map((s) => `${s.description}. ${s.warning ?? ""}`.trim());
  const warnings = [...new Set(steps.filter((s) => s.warning && s.kind !== "manual").map((s) => s.warning as string))];
  const requiresBackup = steps.some((s) => s.requiresBackup);
  const runnable = steps.filter((s) => s.kind !== "irreversible" && s.kind !== "manual");
  const feasibility: RollbackPlan["feasibility"] =
    steps.length === 0 ? "full" : irreversible.length > 0 ? (runnable.length > 0 ? "partial" : "none") : steps.some((s) => s.kind === "partial" || s.kind === "manual" || s.kind === "reversible_with_data_loss") ? "partial" : "full";
  const sql = steps
    .map((s) => `-- ${s.order}. [${s.kind}] (statement ${s.forStatement + 1}) ${s.description}${s.warning ? `\n-- WARNING: ${s.warning}` : ""}${s.sql ? `\n${s.sql}` : ""}`)
    .join("\n\n");
  return { feasibility, steps, irreversible, manualSteps, warnings, requiresBackup, sql };
}
