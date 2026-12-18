/**
 * Helpers over the libpg-query AST.
 *
 * The parser returns untyped JSON (a protobuf rendered as objects). `Ast` is deliberately `any`:
 * every handler narrows what it reads, and a typed mirror of the whole PostgreSQL grammar would
 * be thousands of lines that add no safety here. Nothing outside src/lib/sql and
 * src/features/analysis/handlers should touch raw AST nodes.
 */
export type Ast = any;
/** Returns the single key of a wrapper node such as `{ AlterTableStmt: {...} }`. */
export declare function nodeKind(node: Ast): string;
export declare function nodeBody(node: Ast): Ast;
/** `[{String:{sval:'a'}},{String:{sval:'b'}}]` → `['a','b']`. Accepts a `List` wrapper too. */
export declare function nameParts(list: Ast): string[];
export interface QualifiedName {
    schema?: string;
    name: string;
}
export declare function rangeVar(rv: Ast): QualifiedName;
export declare function partsToQualified(parts: string[]): QualifiedName;
export interface TypeRef {
    /** Canonical base name, e.g. `integer`, `varchar`, `numeric`, or a user type like `public.status`. */
    base: string;
    mods: number[];
    /** Number of array dimensions (0 = not an array). */
    array: number;
}
export declare function isSerialName(name: string): boolean;
export declare function typeFromAst(tn: Ast): TypeRef;
export declare function renderType(t: TypeRef): string;
/** Splits a rendered type back into base + modifiers (inverse of renderType for the shapes we generate). */
export declare function parseRenderedType(s: string): TypeRef;
/** Renders the subset of expressions seen in defaults, CHECKs and index predicates. */
export declare function renderExpr(node: Ast): string;
/** True when a default/expression calls a volatile function (forces a table rewrite when adding a column). */
export declare function isVolatileExpr(node: Ast): boolean;
/** Depth-first walk over every wrapper node in a subtree. */
export declare function walk(node: Ast, visit: (body: Ast, kind: string) => void): void;
/** Collects `ColumnRef` identifiers (unqualified or qualified) in a subtree. */
export declare function columnRefs(node: Ast): string[][];
