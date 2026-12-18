import type { SchemaModel } from "../schema/model";
export type ChangeKind = "table.added" | "table.removed" | "table.renamed" | "column.added" | "column.removed" | "column.renamed" | "column.type_changed" | "column.default_changed" | "column.nullability_changed" | "constraint.added" | "constraint.removed" | "constraint.changed" | "constraint.renamed" | "fk.added" | "fk.removed" | "fk.changed" | "index.added" | "index.removed" | "index.changed" | "index.renamed" | "view.added" | "view.removed" | "view.changed" | "enum.added" | "enum.removed" | "enum.value_added" | "sequence.added" | "sequence.removed";
export type ChangeStatus = "added" | "removed" | "modified" | "renamed" | "unchanged";
export interface ObjectChange {
    kind: ChangeKind;
    objectKind: "table" | "column" | "constraint" | "index" | "view" | "enum" | "sequence";
    /** Qualified table the change belongs to (proposed name, or baseline name if removed). */
    table?: string;
    name: string;
    before?: string;
    after?: string;
    /** Human-readable one-liner. */
    summary: string;
}
export interface DiffResult {
    changes: ObjectChange[];
    /** Count of changes per kind. */
    counts: Partial<Record<ChangeKind, number>>;
    /** Status of each table, keyed by the qualified name in the baseline (removed/renamed) or proposed (added/modified). */
    tableStatus: Record<string, ChangeStatus>;
    /** Status of each foreign key (relationship edge), keyed by constraint id. */
    fkStatus: Record<string, ChangeStatus>;
}
/**
 * Compares two models by stable object id, not by name, so an explicit RENAME is reported as a
 * rename while an unrelated DROP + CREATE with the same names is reported as remove + add.
 */
export declare function diffModels(before: SchemaModel, after: SchemaModel): DiffResult;
