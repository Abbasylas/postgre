import type { Column, Constraint, EnumType, Index, Sequence, Table, View } from "../schema/model";
/** Objects silently removed together with the object a statement targets (CASCADE or automatic). */
export interface Cascaded {
    kind: "index" | "constraint" | "view" | "table" | "sequence" | "column" | "default";
    name: string;
    /** Why it went with the target: explicit CASCADE, or PostgreSQL drops it automatically. */
    reason: "cascade" | "automatic";
}
interface Base {
    /** Index of the statement in the migration script. */
    stmt: number;
}
interface TableScoped extends Base {
    table: string;
    tableId: string;
}
/**
 * Semantic effects of a statement on the schema. Rules, rollback planning and the rollout
 * simulation read effects instead of re-inspecting SQL, so adding a statement type means adding a
 * handler that emits effects, not changing every consumer.
 */
export type Effect = (TableScoped & {
    kind: "table.create";
    snapshot: Table;
}) | (TableScoped & {
    kind: "table.drop";
    snapshot: Table;
    cascade: boolean;
    cascaded: Cascaded[];
    ifExists: boolean;
}) | (TableScoped & {
    kind: "table.rename";
    from: string;
    to: string;
}) | (TableScoped & {
    kind: "table.truncate";
    cascade: boolean;
}) | (TableScoped & {
    kind: "column.add";
    column: Column;
    ifNotExists: boolean;
}) | (TableScoped & {
    kind: "column.drop";
    column: Column;
    cascade: boolean;
    cascaded: Cascaded[];
}) | (TableScoped & {
    kind: "column.rename";
    columnId: string;
    from: string;
    to: string;
}) | (TableScoped & {
    kind: "column.type";
    columnId: string;
    column: string;
    from: string;
    to: string;
    using?: string;
}) | (TableScoped & {
    kind: "column.notnull";
    columnId: string;
    column: string;
    value: boolean;
    hadValidNotNullCheck: boolean;
}) | (TableScoped & {
    kind: "column.default";
    columnId: string;
    column: string;
    from?: string;
    to?: string;
    volatile: boolean;
}) | (TableScoped & {
    kind: "constraint.add";
    constraint: Constraint;
    usesExistingIndex: boolean;
}) | (TableScoped & {
    kind: "constraint.drop";
    constraint: Constraint;
    cascaded: Cascaded[];
}) | (TableScoped & {
    kind: "constraint.validate";
    constraint: Constraint;
}) | (TableScoped & {
    kind: "constraint.rename";
    from: string;
    to: string;
}) | (Base & {
    kind: "index.create";
    index: Index;
    concurrently: boolean;
    tableId: string;
}) | (Base & {
    kind: "index.drop";
    index: Index;
    concurrently: boolean;
    tableId: string;
}) | (Base & {
    kind: "index.rename";
    from: string;
    to: string;
    tableId: string;
}) | (Base & {
    kind: "view.create";
    view: View;
    replaced?: View;
}) | (Base & {
    kind: "view.drop";
    view: View;
}) | (Base & {
    kind: "enum.create";
    enum: EnumType;
}) | (Base & {
    kind: "enum.addValue";
    enum: EnumType;
    value: string;
}) | (Base & {
    kind: "enum.drop";
    enum: EnumType;
}) | (Base & {
    kind: "sequence.create";
    sequence: Sequence;
}) | (Base & {
    kind: "sequence.drop";
    sequence: Sequence;
}) | (Base & {
    kind: "schema.create";
    schema: string;
}) | (Base & {
    kind: "dml";
    op: "insert" | "update" | "delete";
    table?: string;
    hasWhere: boolean;
}) | (Base & {
    kind: "transaction";
    action: "begin" | "commit" | "rollback" | "other";
}) | (Base & {
    kind: "session";
    name: string;
    value?: string;
}) | (Base & {
    kind: "noop";
    note: string;
});
export type EffectKind = Effect["kind"];
export type StatementStatus = "applied" | "unsupported" | "error";
/** Result of analysing one statement. */
export interface StatementResult {
    index: number;
    kind: string;
    text: string;
    startLine: number;
    endLine: number;
    status: StatementStatus;
    /** Why the statement is unsupported, or why PostgreSQL would reject it. */
    message?: string;
    /** Tables a rejected DROP TABLE attempted to remove. */
    attemptedDrops?: string[];
    effects: Effect[];
}
export {};
