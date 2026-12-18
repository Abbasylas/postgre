"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPAQUE_KINDS = exports.HANDLERS = void 0;
const other_1 = require("./other");
const table_1 = require("./table");
/**
 * One handler per parser node kind. To support a new statement, add a handler here that mutates
 * the model and returns effects; rules and rollback planning read effects, so they need no change.
 */
exports.HANDLERS = {
    CreateStmt: table_1.createTable,
    AlterTableStmt: table_1.alterTable,
    RenameStmt: table_1.renameStmt,
    DropStmt: other_1.dropStmt,
    IndexStmt: other_1.indexStmt,
    ViewStmt: other_1.viewStmt,
    CreateEnumStmt: other_1.createEnum,
    AlterEnumStmt: other_1.alterEnum,
    CreateSeqStmt: other_1.createSeq,
    AlterSeqStmt: other_1.alterSeq,
    CreateSchemaStmt: other_1.createSchema,
    TruncateStmt: other_1.truncate,
    InsertStmt: (0, other_1.dml)("insert"),
    UpdateStmt: (0, other_1.dml)("update"),
    DeleteStmt: (0, other_1.dml)("delete"),
    TransactionStmt: other_1.transaction,
    VariableSetStmt: other_1.variableSet,
    VariableResetStmt: (0, other_1.noop)("session setting reset"),
    CommentStmt: (0, other_1.noop)("comment: no structural effect"),
    GrantStmt: (0, other_1.noop)("privileges are not modelled"),
    AlterOwnerStmt: (0, other_1.noop)("ownership is not modelled"),
    VariableShowStmt: (0, other_1.noop)("SHOW has no effect"),
};
/** Statement kinds that cannot be analysed statically and are called out by a dedicated rule. */
exports.OPAQUE_KINDS = new Set(["DoStmt", "CreateFunctionStmt", "CallStmt", "CreateTrigStmt", "CreateExtensionStmt", "CopyStmt"]);
