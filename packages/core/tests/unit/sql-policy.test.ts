import { describe, expect, it } from "vitest";
import { parseSql } from "../../src/lib/sql/parse";
import { checkRehearsalPolicy } from "../../src/features/rehearsal/sql-policy";

async function policy(sql: string) {
  const r = await parseSql(sql);
  if (!r.ok) throw new Error(r.error.message);
  return checkRehearsalPolicy(r.statements);
}

describe("rehearsal SQL policy", () => {
  it("allows ordinary schema migrations", async () => {
    const r = await policy("ALTER TABLE t ADD COLUMN c int; CREATE INDEX i ON t (c); UPDATE t SET c = 1;");
    expect(r).toEqual({ allowed: true, violations: [] });
  });

  it.each([
    ["COMMIT;", "STATEMENT_NOT_ALLOWED"],
    ["COPY t FROM PROGRAM 'curl evil';", "COPY_NOT_ALLOWED"],
    ["ALTER SYSTEM SET fsync = off;", "STATEMENT_NOT_ALLOWED"],
    ["CREATE EXTENSION dblink;", "STATEMENT_NOT_ALLOWED"],
    ["CREATE ROLE r SUPERUSER;", "STATEMENT_NOT_ALLOWED"],
    ["SET ROLE postgres;", "STATEMENT_NOT_ALLOWED"],
    ["DROP DATABASE prod;", "STATEMENT_NOT_ALLOWED"],
    ["SELECT pg_read_file('/etc/passwd');", "FUNCTION_NOT_ALLOWED"],
    ["SELECT pg_sleep(3600);", "FUNCTION_NOT_ALLOWED"],
    ["UPDATE t SET c = (SELECT lo_import('/etc/passwd'));", "FUNCTION_NOT_ALLOWED"],
  ])("refuses %s", async (sql, code) => {
    const r = await policy(sql);
    expect(r.allowed).toBe(false);
    expect(r.violations[0]?.code).toBe(code);
  });

  it("refuses by default: a statement kind that is not on the allow-list is never runnable", async () => {
    const r = await policy("LISTEN ch;");
    expect(r.allowed).toBe(false);
  });

  it("treats a malicious comment as inert text", async () => {
    const r = await policy("-- COMMIT; DROP DATABASE prod;\nCREATE TABLE a (id int);");
    expect(r.allowed).toBe(true);
  });

  it("reports the statement number and line of each violation", async () => {
    const r = await policy("CREATE TABLE a (id int);\n\nCOMMIT;");
    expect(r.violations[0]).toMatchObject({ statement: 1, line: 3 });
  });
});
