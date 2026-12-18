import type { Handler } from "./context";
/**
 * One handler per parser node kind. To support a new statement, add a handler here that mutates
 * the model and returns effects; rules and rollback planning read effects, so they need no change.
 */
export declare const HANDLERS: Record<string, Handler>;
/** Statement kinds that cannot be analysed statically and are called out by a dedicated rule. */
export declare const OPAQUE_KINDS: Set<string>;
