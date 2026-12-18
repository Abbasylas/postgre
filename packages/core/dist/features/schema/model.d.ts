/**
 * Structured, JSON-serialisable representation of a PostgreSQL schema.
 *
 * Objects carry a stable `id` assigned on creation and preserved across renames. That is what lets
 * the diff tell an explicit RENAME from an unrelated drop + create.
 * Keys of the maps are qualified names: `schema.name` (identifiers are already case-folded by the parser).
 */
export interface TypeInfo {
    base: string;
    mods: number[];
    array: number;
}
export interface Column {
    id: string;
    name: string;
    /** Canonical rendered type, e.g. `varchar(10)`, `numeric(12,2)`, `integer[]`. */
    type: string;
    nullable: boolean;
    default?: string;
    /** True when the default expression calls a volatile function (rewrite on ADD COLUMN). */
    defaultVolatile?: boolean;
    identity?: "always" | "by default";
    generated?: string;
}
export type ConstraintKind = "p" | "u" | "f" | "c";
export interface Constraint {
    id: string;
    name: string;
    kind: ConstraintKind;
    columns: string[];
    /** Qualified referenced table (foreign keys). */
    refTable?: string;
    refColumns?: string[];
    onDelete?: string;
    onUpdate?: string;
    /** CHECK expression text. */
    expr?: string;
    /** Column names referenced by a CHECK expression. */
    exprColumns?: string[];
    notValid: boolean;
}
export interface Table {
    id: string;
    schema: string;
    name: string;
    columns: Column[];
    constraints: Constraint[];
}
export interface Index {
    id: string;
    schema: string;
    name: string;
    /** Qualified table. */
    table: string;
    /** Column names, or expression text for expression indexes. */
    columns: string[];
    /** Subset of `columns` that are plain column references. */
    plainColumns: string[];
    unique: boolean;
    method: string;
    where?: string;
}
export interface ViewDep {
    /** Qualified table (or view). */
    table: string;
    /** Column name when the view references a specific column. */
    column?: string;
}
export interface View {
    id: string;
    schema: string;
    name: string;
    /** Statement text that created the view (kept verbatim, never executed). */
    sql: string;
    deps: ViewDep[];
}
export interface EnumType {
    id: string;
    schema: string;
    name: string;
    values: string[];
}
export interface Sequence {
    id: string;
    schema: string;
    name: string;
    ownedBy?: {
        table: string;
        column: string;
    };
}
export interface SchemaModel {
    nextId: number;
    schemas: string[];
    tables: Record<string, Table>;
    views: Record<string, View>;
    enums: Record<string, EnumType>;
    sequences: Record<string, Sequence>;
    indexes: Record<string, Index>;
}
export declare function emptyModel(): SchemaModel;
export declare function cloneModel(m: SchemaModel): SchemaModel;
export declare function newId(m: SchemaModel, prefix: string): string;
export declare const qn: (schema: string, name: string) => string;
export declare function findColumn(t: Table, name: string): Column | undefined;
export declare function findConstraint(t: Table, name: string): Constraint | undefined;
export declare function primaryKey(t: Table): Constraint | undefined;
/** Every object id present in a model, used to decide whether an object "existed in the baseline". */
export declare function allIds(m: SchemaModel): Set<string>;
export interface ModelStats {
    schemas: number;
    tables: number;
    columns: number;
    views: number;
    enums: number;
    sequences: number;
    indexes: number;
    foreignKeys: number;
}
export declare function modelStats(m: SchemaModel): ModelStats;
