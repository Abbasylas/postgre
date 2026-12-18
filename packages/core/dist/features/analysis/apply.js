"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyStatements = applyStatements;
const model_1 = require("../schema/model");
const context_1 = require("./handlers/context");
const registry_1 = require("./handlers/registry");
const ast_1 = require("../../lib/sql/ast");
/**
 * Applies parsed statements to a copy of `base`, one at a time. A statement that PostgreSQL would
 * reject, or that this engine does not model, leaves the schema unchanged and is reported, so later
 * statements are still analysed against the last known-good state.
 */
function applyStatements(base, statements, pgVersion, state = { searchPath: ["public"], pgVersion }) {
    let model = (0, model_1.cloneModel)(base);
    const results = [];
    for (const s of statements) {
        const result = { index: s.index, kind: s.kind, text: s.text, startLine: s.startLine, endLine: s.endLine, status: "applied", effects: [] };
        const handler = registry_1.HANDLERS[s.kind];
        if (!handler) {
            result.status = "unsupported";
            result.message = `${s.kind} is not analysed by this engine; its effect on the schema is unknown.`;
        }
        else {
            const working = (0, model_1.cloneModel)(model);
            const savedPath = [...state.searchPath];
            try {
                result.effects = handler((0, ast_1.nodeBody)(s.node), { model: working, state, stmt: s.index, text: s.text });
                model = working;
            }
            catch (e) {
                state.searchPath = savedPath;
                if (e instanceof context_1.UnsupportedError) {
                    result.status = "unsupported";
                    result.message = e.message;
                }
                else if (e instanceof context_1.StatementError) {
                    result.status = "error";
                    result.message = e.message;
                    if (e.attemptedDrops)
                        result.attemptedDrops = e.attemptedDrops;
                }
                else
                    throw e;
            }
        }
        results.push(result);
    }
    return { model, results };
}
