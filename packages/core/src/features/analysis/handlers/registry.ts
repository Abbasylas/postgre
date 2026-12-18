import type { Handler } from "./context";
import { alterEnum, createEnum, createSchema, createSeq, alterSeq, dml, dropStmt, indexStmt, noop, transaction, truncate, variableSet, viewStmt } from "./other";
import { alterTable, createTable, renameStmt } from "./table";

/**
 * One handler per parser node kind. To support a new statement, add a handler here that mutates
 * the model and returns effects; rules and rollback planning read effects, so they need no change.
 */
export const HANDLERS: Record<string, Handler> = {
  CreateStmt: createTable,
  AlterTableStmt: alterTable,
  RenameStmt: renameStmt,
  DropStmt: dropStmt,
  IndexStmt: indexStmt,
  ViewStmt: viewStmt,
  CreateEnumStmt: createEnum,
  AlterEnumStmt: alterEnum,
  CreateSeqStmt: createSeq,
  AlterSeqStmt: alterSeq,
  CreateSchemaStmt: createSchema,
  TruncateStmt: truncate,
  InsertStmt: dml("insert"),
  UpdateStmt: dml("update"),
  DeleteStmt: dml("delete"),
  TransactionStmt: transaction,
  VariableSetStmt: variableSet,
  VariableResetStmt: noop("session setting reset"),
  CommentStmt: noop("comment: no structural effect"),
  GrantStmt: noop("privileges are not modelled"),
  AlterOwnerStmt: noop("ownership is not modelled"),
  VariableShowStmt: noop("SHOW has no effect"),
};

/** Statement kinds that cannot be analysed statically and are called out by a dedicated rule. */
export const OPAQUE_KINDS = new Set(["DoStmt", "CreateFunctionStmt", "CallStmt", "CreateTrigStmt", "CreateExtensionStmt", "CopyStmt"]);
