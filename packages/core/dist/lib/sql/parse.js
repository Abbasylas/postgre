"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_LIMITS = void 0;
exports.parseSql = parseSql;
const libpg_query_1 = require("libpg-query");
const ast_1 = require("./ast");
exports.DEFAULT_LIMITS = { maxBytes: 512 * 1024, maxStatements: 2000 };
let ready;
function ensureLoaded() {
    ready ??= (0, libpg_query_1.loadModule)();
    return ready;
}
/** Converts a 0-based UTF-8 byte offset (what libpg-query reports for statement locations) into a line/column in the text. */
function positionFromByteOffset(bytes, byteOffset) {
    const prefix = bytes.subarray(0, Math.max(0, Math.min(byteOffset, bytes.length))).toString("utf8");
    const lines = prefix.split("\n");
    return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 };
}
/** Converts a 0-based character (code point) index into a 1-based line/column. libpg-query reports error cursors in characters, but statement locations in bytes. */
function positionFromCharOffset(text, charOffset) {
    const prefix = Array.from(text).slice(0, Math.max(0, charOffset)).join("");
    const lines = prefix.split("\n");
    return { line: lines.length, column: Array.from(lines[lines.length - 1] ?? "").length + 1 };
}
/**
 * Parses SQL text with the real PostgreSQL grammar. The text is only parsed, never executed.
 * Limits are checked before the parser sees the input.
 */
async function parseSql(text, limits = exports.DEFAULT_LIMITS) {
    const bytes = Buffer.from(text, "utf8");
    if (bytes.length > limits.maxBytes) {
        return { ok: false, error: { code: "TOO_LARGE", message: `SQL is ${bytes.length} bytes; the limit is ${limits.maxBytes}.` } };
    }
    if (text.includes("\u0000")) {
        return { ok: false, error: { code: "INVALID_CONTENT", message: "SQL contains NUL bytes, which PostgreSQL does not accept." } };
    }
    if (text.trim() === "") {
        return { ok: false, error: { code: "EMPTY", message: "SQL is empty." } };
    }
    await ensureLoaded();
    try {
        const result = await (0, libpg_query_1.parse)(text);
        const stmts = result.stmts ?? [];
        if (stmts.length === 0) {
            return { ok: false, error: { code: "EMPTY", message: "SQL contains only comments or whitespace." } };
        }
        if (stmts.length > limits.maxStatements) {
            return { ok: false, error: { code: "TOO_MANY_STATEMENTS", message: `SQL has ${stmts.length} statements; the limit is ${limits.maxStatements}.` } };
        }
        const statements = stmts.map((s, index) => {
            const start = s.stmt_location ?? 0;
            const len = s.stmt_len ?? 0;
            const slice = bytes.subarray(start, len > 0 ? start + len : bytes.length).toString("utf8");
            const leading = slice.length - slice.trimStart().length;
            const startByte = start + Buffer.byteLength(slice.slice(0, leading));
            const trimmed = slice.trim().replace(/;+\s*$/, "");
            const startPos = positionFromByteOffset(bytes, startByte);
            return { index, node: s.stmt, kind: (0, ast_1.nodeKind)(s.stmt), text: trimmed, startLine: startPos.line, endLine: startPos.line + trimmed.split("\n").length - 1 };
        });
        return { ok: true, statements };
    }
    catch (e) {
        const details = e.sqlDetails;
        const message = details?.message ?? (e instanceof Error ? e.message : "Syntax error");
        const pos = typeof details?.cursorPosition === "number" ? positionFromCharOffset(text, details.cursorPosition) : undefined;
        return { ok: false, error: { code: "SYNTAX", message, line: pos?.line, column: pos?.column } };
    }
}
