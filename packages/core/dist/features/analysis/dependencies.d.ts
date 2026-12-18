import type { SchemaModel } from "../schema/model";
import type { StatementResult } from "./effects";
export type DepKind = "table" | "column" | "constraint" | "index" | "view" | "sequence" | "enum";
export type EdgeKind = "member" | "fk" | "constraint_on" | "index_on" | "view_uses" | "default_uses" | "owned_by" | "typed_as";
export interface DepNode {
    /** Stable object id (survives renames). */
    id: string;
    kind: DepKind;
    /** Qualified human name, e.g. `public.orders.user_id`. */
    label: string;
}
/** `from` depends on `to`. */
export interface DepEdge {
    from: string;
    to: string;
    kind: EdgeKind;
}
export interface DepGraph {
    nodes: Record<string, DepNode>;
    edges: DepEdge[];
}
export declare function buildGraph(m: SchemaModel): DepGraph;
export interface Impacted {
    id: string;
    kind: DepKind;
    label: string;
    /** Edge kinds along the path that connect it to the target. */
    via: EdgeKind;
}
export interface StatementImpact {
    stmt: number;
    /** Objects the statement changes directly. */
    targets: DepNode[];
    /** Objects that depend directly on a target. */
    direct: Impacted[];
    /** Objects reached only through other dependents. */
    indirect: Impacted[];
    /** Dependency chains from a target to each indirectly affected object (labels). */
    chains: string[][];
}
export interface InvalidatedRelationship {
    stmt: number;
    from: string;
    to: string;
    kind: EdgeKind;
    reason: string;
}
export interface OrderingIssue {
    stmt: number;
    message: string;
}
export interface DependencyAnalysis {
    graph: {
        nodes: number;
        edges: number;
    };
    impacts: StatementImpact[];
    invalidated: InvalidatedRelationship[];
    ordering: {
        scriptOrder: number[];
        suggestedOrder: number[];
        issues: OrderingIssue[];
        changed: boolean;
    };
}
export declare function analyzeDependencies(baseline: SchemaModel, results: StatementResult[]): DependencyAnalysis;
