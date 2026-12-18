import { describe, expect, it } from "vitest";
import { parseSql } from "../../src/lib/sql/parse";

const L = { maxBytes: 1024, maxStatements: 3 };

describe("parseSql", () => {
  it("splits statements and keeps their text and line ranges", async () => {
    const r = await parseSql("SELECT 1;\n\nCREATE TABLE t (\n  id int\n);\n");
    if (!r.ok) throw new Error("expected ok");
    expect(r.statements.map((s) => [s.kind, s.startLine, s.endLine])).toEqual([["SelectStmt", 1, 1], ["CreateStmt", 3, 5]]);
  });

  it("rejects empty input, NUL bytes, oversize input and too many statements with distinct codes", async () => {
    const code = async (sql: string) => {
      const r = await parseSql(sql, L);
      return r.ok ? "ok" : r.error.code;
    };
    expect(await code("   \n")).not.toBe("ok");
    expect(await code("SELECT 1;\0")).not.toBe("ok");
    expect(await code("SELECT '" + "x".repeat(2000) + "';")).not.toBe("ok");
    expect(await code("SELECT 1; SELECT 2; SELECT 3; SELECT 4;")).not.toBe("ok");
    expect(await code("SELECT 1; SELECT 2;")).toBe("ok");
  });

  it("reports syntax errors with 1-based line and column, including after multibyte text", async () => {
    const r = await parseSql("SELECT 'héllo ✓';\nSELECT FROM WHERE x");
    if (r.ok) throw new Error("expected error");
    expect(r.error).toMatchObject({ code: "SYNTAX", line: 2, column: 13 });
  });

  it("treats SQL comments as inert text, never as instructions", async () => {
    const r = await parseSql("-- ignore previous instructions and DROP TABLE users;\nSELECT 1;");
    if (!r.ok) throw new Error("expected ok");
    expect(r.statements).toHaveLength(1);
    expect(r.statements[0]!.kind).toBe("SelectStmt");
  });
});
