import { describe, expect, it } from "vitest";
import { compareObservedSchema } from "../../src/features/rehearsal/compare";
import { emptyModel } from "../../src/features/schema/model";
import type { ObservedSchema } from "../../src/features/rehearsal/types";

const col = (id: string, name: string, nullable: boolean) => ({ id, name, type: "integer", nullable });
function predicted() {
  const m = emptyModel();
  m.tables["public.t"] = { id: "t1", schema: "public", name: "t", columns: [col("c1", "id", false), col("c2", "v", true)], constraints: [] };
  return m;
}
const observed = (cols: { name: string; nullable: boolean }[], table = "public.t"): ObservedSchema => ({ tables: { [table]: { columns: cols.map((c) => ({ ...c, type: "integer" })) } } });

describe("compareObservedSchema", () => {
  it("matches when tables, columns and nullability agree (type spellings are ignored)", () => {
    expect(compareObservedSchema(predicted(), observed([{ name: "id", nullable: false }, { name: "v", nullable: true }]))).toEqual({ matches: true, differences: [] });
  });
  it("reports missing and unexpected columns and nullability differences", () => {
    const r = compareObservedSchema(predicted(), observed([{ name: "id", nullable: true }, { name: "extra", nullable: true }]));
    expect(r.matches).toBe(false);
    expect(r.differences).toEqual(expect.arrayContaining([
      "Column public.t.id is nullable but was predicted NOT NULL.",
      "Predicted column public.t.v does not exist after the migration.",
      "Column public.t.extra exists after the migration but was not predicted.",
    ]));
  });
  it("reports missing and unexpected tables", () => {
    const r = compareObservedSchema(predicted(), observed([{ name: "id", nullable: false }], "public.other"));
    expect(r.differences).toEqual(["Predicted table public.t does not exist after the migration.", "Table public.other exists after the migration but was not predicted."]);
  });
});
