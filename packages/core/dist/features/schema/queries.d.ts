import type { Constraint, Index, SchemaModel, Table, View } from "./model";
export declare const tableKeyOf: (t: Table) => string;
export interface FkRef {
    table: Table;
    constraint: Constraint;
}
/** Foreign keys (on any table) that reference `target`, optionally only those using `column`. */
export declare function fksReferencing(model: SchemaModel, target: string, column?: string): FkRef[];
export declare function indexesOn(model: SchemaModel, tableKey: string, column?: string): Index[];
/** Views that reference the table (or the specific column), including views built on other views. */
export declare function viewsUsing(model: SchemaModel, target: string, column?: string): View[];
/** Columns (table.column) whose type is the given enum key. */
export declare function columnsOfType(model: SchemaModel, typeKey: string): {
    table: Table;
    column: string;
}[];
/** Columns whose default calls nextval() on the given sequence. */
export declare function columnsUsingSequence(model: SchemaModel, seq: string): {
    table: Table;
    column: string;
}[];
