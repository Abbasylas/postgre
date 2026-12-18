import type { SchemaModel } from "../schema/model";
import type { ObservedSchema, SchemaComparison } from "./types";

/**
 * Compares the static simulation's predicted schema with the catalog actually observed after running the migration.
 * Table and column names and nullability are compared; type spellings are not (PostgreSQL renders them differently
 * from the model), so a type difference is never reported as a mismatch here.
 */
export function compareObservedSchema(predicted: SchemaModel, observed: ObservedSchema): SchemaComparison {
  const differences: string[] = [];
  const predictedTables = new Set(Object.keys(predicted.tables));
  const observedTables = new Set(Object.keys(observed.tables));
  for (const t of [...predictedTables].sort()) if (!observedTables.has(t)) differences.push(`Predicted table ${t} does not exist after the migration.`);
  for (const t of [...observedTables].sort()) if (!predictedTables.has(t)) differences.push(`Table ${t} exists after the migration but was not predicted.`);
  for (const t of [...predictedTables].filter((x) => observedTables.has(x)).sort()) {
    const p = predicted.tables[t]!;
    const o = observed.tables[t]!;
    const pc = new Map(p.columns.map((c) => [c.name, c]));
    const oc = new Map(o.columns.map((c) => [c.name, c]));
    for (const [name, c] of pc) {
      const real = oc.get(name);
      if (!real) differences.push(`Predicted column ${t}.${name} does not exist after the migration.`);
      else if (real.nullable !== c.nullable) differences.push(`Column ${t}.${name} is ${real.nullable ? "nullable" : "NOT NULL"} but was predicted ${c.nullable ? "nullable" : "NOT NULL"}.`);
    }
    for (const name of oc.keys()) if (!pc.has(name)) differences.push(`Column ${t}.${name} exists after the migration but was not predicted.`);
  }
  return { matches: differences.length === 0, differences };
}
