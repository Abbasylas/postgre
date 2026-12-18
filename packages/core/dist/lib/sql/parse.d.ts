import type { Ast } from "./ast";
export interface ParseLimits {
    maxBytes: number;
    maxStatements: number;
}
export declare const DEFAULT_LIMITS: ParseLimits;
export interface ParsedStatement {
    index: number;
    /** AST wrapper node, e.g. `{ AlterTableStmt: {...} }`. */
    node: Ast;
    /** Node kind such as `AlterTableStmt`. */
    kind: string;
    /** Trimmed source text of this statement (without the terminating semicolon). */
    text: string;
    startLine: number;
    endLine: number;
}
export interface ParseError {
    code: "EMPTY" | "TOO_LARGE" | "TOO_MANY_STATEMENTS" | "INVALID_CONTENT" | "SYNTAX";
    message: string;
    line?: number;
    column?: number;
}
export type ParseOutcome = {
    ok: true;
    statements: ParsedStatement[];
} | {
    ok: false;
    error: ParseError;
};
/**
 * Parses SQL text with the real PostgreSQL grammar. The text is only parsed, never executed.
 * Limits are checked before the parser sees the input.
 */
export declare function parseSql(text: string, limits?: ParseLimits): Promise<ParseOutcome>;
