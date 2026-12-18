import type { ParsedStatement } from "@/lib/sql/parse";
import type { SchemaModel } from "@/features/schema/model";
import { cloneModel } from "@/features/schema/model";
import type { StatementResult } from "./effects";
import type { ScriptState } from "./handlers/context";
import { StatementError, UnsupportedError } from "./handlers/context";
import { HANDLERS } from "./handlers/registry";
import { nodeBody } from "@/lib/sql/ast";

/**
 * Applies parsed statements to a copy of `base`, one at a time. A statement that PostgreSQL would
 * reject, or that this engine does not model, leaves the schema unchanged and is reported, so later
 * statements are still analysed against the last known-good state.
 */
export function applyStatements(base: SchemaModel, statements: ParsedStatement[], pgVersion: number, state: ScriptState = { searchPath: ["public"], pgVersion }): { model: SchemaModel; results: StatementResult[] } {
  let model = cloneModel(base);
  const results: StatementResult[] = [];
  for (const s of statements) {
    const result: StatementResult = { index: s.index, kind: s.kind, text: s.text, startLine: s.startLine, endLine: s.endLine, status: "applied", effects: [] };
    const handler = HANDLERS[s.kind];
    if (!handler) {
      result.status = "unsupported";
      result.message = `${s.kind} is not analysed by this engine; its effect on the schema is unknown.`;
    } else {
      const working = cloneModel(model);
      const savedPath = [...state.searchPath];
      try {
        result.effects = handler(nodeBody(s.node), { model: working, state, stmt: s.index, text: s.text });
        model = working;
      } catch (e) {
        state.searchPath = savedPath;
        if (e instanceof UnsupportedError) {
          result.status = "unsupported";
          result.message = e.message;
        } else if (e instanceof StatementError) {
          result.status = "error";
          result.message = e.message;
          if (e.attemptedDrops) result.attemptedDrops = e.attemptedDrops;
        } else throw e;
      }
    }
    results.push(result);
  }
  return { model, results };
}
