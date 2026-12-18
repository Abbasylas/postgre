import type { SchemaModel } from "@/features/schema/model";
import { columnsOfType, columnsUsingSequence } from "@/features/schema/queries";
import type { Effect, StatementResult } from "./effects";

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

export function buildGraph(m: SchemaModel): DepGraph {
  const nodes: Record<string, DepNode> = {};
  const edges: DepEdge[] = [];
  const node = (id: string, kind: DepKind, label: string): void => void (nodes[id] = { id, kind, label });
  const colId = (tableKey: string, col: string): string | undefined => m.tables[tableKey]?.columns.find((c) => c.name === col)?.id;
  const edge = (from: string | undefined, to: string | undefined, kind: EdgeKind): void => {
    if (from && to) edges.push({ from, to, kind });
  };

  for (const [key, t] of Object.entries(m.tables)) {
    node(t.id, "table", key);
    for (const c of t.columns) {
      node(c.id, "column", `${key}.${c.name}`);
      edge(c.id, t.id, "member");
      const typeKey = c.type.replace(/\[\]$/, "");
      if (m.enums[typeKey]) edge(c.id, m.enums[typeKey]?.id, "typed_as");
    }
    for (const k of t.constraints) {
      node(k.id, "constraint", `${key}.${k.name}`);
      edge(k.id, t.id, "member");
      for (const col of k.columns) edge(k.id, colId(key, col), "constraint_on");
      if (k.kind === "f" && k.refTable) {
        edge(k.id, m.tables[k.refTable]?.id, "fk");
        for (const rc of k.refColumns ?? []) edge(k.id, colId(k.refTable, rc), "fk");
      }
    }
  }
  for (const [key, i] of Object.entries(m.indexes)) {
    node(i.id, "index", key);
    edge(i.id, m.tables[i.table]?.id, "index_on");
    for (const c of i.plainColumns) edge(i.id, colId(i.table, c), "index_on");
  }
  for (const [key, v] of Object.entries(m.views)) {
    node(v.id, "view", key);
    for (const d of v.deps) edge(v.id, d.column ? colId(d.table, d.column) : (m.tables[d.table]?.id ?? m.views[d.table]?.id), "view_uses");
  }
  for (const [key, s] of Object.entries(m.sequences)) {
    node(s.id, "sequence", key);
    if (s.ownedBy) edge(s.id, colId(s.ownedBy.table, s.ownedBy.column), "owned_by");
    for (const u of columnsUsingSequence(m, key)) edge(colId(`${u.table.schema}.${u.table.name}`, u.column), s.id, "default_uses");
  }
  for (const [key, e] of Object.entries(m.enums)) {
    node(e.id, "enum", key);
    void columnsOfType;
  }
  return { nodes, edges };
}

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
  graph: { nodes: number; edges: number };
  impacts: StatementImpact[];
  invalidated: InvalidatedRelationship[];
  ordering: { scriptOrder: number[]; suggestedOrder: number[]; issues: OrderingIssue[]; changed: boolean };
}

/** Ids of baseline objects an effect changes. */
function targetIds(e: Effect): { ids: string[]; reason: string } {
  switch (e.kind) {
    case "table.drop": return { ids: [e.tableId], reason: "table dropped" };
    case "table.truncate": return { ids: [e.tableId], reason: "table truncated" };
    case "table.rename": return { ids: [e.tableId], reason: "table renamed" };
    case "column.drop": return { ids: [e.column.id], reason: "column dropped" };
    case "column.rename": return { ids: [e.columnId], reason: "column renamed" };
    case "column.type": return { ids: [e.columnId], reason: "column type changed" };
    case "column.notnull": return { ids: [e.columnId], reason: "nullability changed" };
    case "column.default": return { ids: [e.columnId], reason: "default changed" };
    case "constraint.drop": return { ids: [e.constraint.id], reason: "constraint dropped" };
    case "index.drop": return { ids: [e.index.id], reason: "index dropped" };
    case "view.drop": return { ids: [e.view.id], reason: "view dropped" };
    case "view.create": return { ids: e.replaced ? [e.replaced.id] : [], reason: "view replaced" };
    case "enum.drop": return { ids: [e.enum.id], reason: "type dropped" };
    case "sequence.drop": return { ids: [e.sequence.id], reason: "sequence dropped" };
    default: return { ids: [], reason: "" };
  }
}

/** Effects that invalidate what depends on their target (as opposed to merely touching it). */
const INVALIDATING = new Set(["table.drop", "table.rename", "column.drop", "column.rename", "column.type", "enum.drop", "sequence.drop", "constraint.drop", "index.drop", "view.drop"]);

export function analyzeDependencies(baseline: SchemaModel, results: StatementResult[]): DependencyAnalysis {
  const g = buildGraph(baseline);
  const dependentsOf = new Map<string, DepEdge[]>();
  for (const e of g.edges) {
    const list = dependentsOf.get(e.to) ?? [];
    list.push(e);
    dependentsOf.set(e.to, list);
  }
  const label = (id: string): string => g.nodes[id]?.label ?? id;
  const impacts: StatementImpact[] = [];
  const invalidated: InvalidatedRelationship[] = [];

  for (const r of results) {
    const targets = new Map<string, string>();
    for (const e of r.effects) for (const id of targetIds(e).ids) if (g.nodes[id]) targets.set(id, e.kind);
    if (!targets.size) continue;
    const direct: Impacted[] = [];
    const indirect: Impacted[] = [];
    const chains: string[][] = [];
    const seen = new Set<string>(targets.keys());
    // Breadth-first over reverse edges; a table's own columns count as directly affected by table-level changes.
    let frontier = [...targets.keys()].map((id) => ({ id, path: [label(id)] }));
    for (let depth = 0; frontier.length && depth < 8; depth++) {
      const next: typeof frontier = [];
      for (const f of frontier) {
        for (const edge of dependentsOf.get(f.id) ?? []) {
          if (seen.has(edge.from)) continue;
          seen.add(edge.from);
          const n = g.nodes[edge.from];
          if (!n) continue;
          const item: Impacted = { id: n.id, kind: n.kind, label: n.label, via: edge.kind };
          const path = [...f.path, n.label];
          if (depth === 0) direct.push(item);
          else {
            indirect.push(item);
            chains.push(path);
          }
          next.push({ id: n.id, path });
        }
      }
      frontier = next;
    }
    impacts.push({ stmt: r.index, targets: [...targets.keys()].map((id) => g.nodes[id] as DepNode), direct, indirect, chains });

    for (const e of r.effects) {
      if (!INVALIDATING.has(e.kind)) continue;
      for (const id of targetIds(e).ids) {
        for (const edge of dependentsOf.get(id) ?? []) {
          if (edge.kind === "member") continue;
          invalidated.push({ stmt: r.index, from: label(edge.from), to: label(id), kind: edge.kind, reason: targetIds(e).reason });
        }
      }
    }
  }
  return { graph: { nodes: Object.keys(g.nodes).length, edges: g.edges.length }, impacts, invalidated, ordering: suggestOrder(results) };
}

/**
 * Orders statements so objects that depend on a dropped object are removed first.
 * Only constraints we can prove from the effects are used: a DROP TABLE must follow the statements
 * that drop foreign keys pointing at it. Everything else keeps its script position.
 */
function suggestOrder(results: StatementResult[]): DependencyAnalysis["ordering"] {
  const n = results.length;
  const scriptOrder = results.map((r) => r.index);
  const before = new Map<number, Set<number>>(); // stmt -> statements that must come first
  const issues: OrderingIssue[] = [];
  const droppedFkRefs = new Map<number, string>(); // stmt that drops an FK -> table it referenced
  results.forEach((r) => {
    for (const e of r.effects) if (e.kind === "constraint.drop" && e.constraint.kind === "f" && e.constraint.refTable) droppedFkRefs.set(r.index, e.constraint.refTable);
    for (const e of r.effects) if (e.kind === "table.drop") for (const f of e.snapshot.constraints) if (f.kind === "f" && f.refTable) droppedFkRefs.set(r.index, f.refTable);
  });
  for (const r of results) {
    const dropped = [...r.effects.filter((e) => e.kind === "table.drop").map((e) => (e.kind === "table.drop" ? e.table : "")), ...(r.attemptedDrops ?? [])];
    for (const table of dropped) {
      for (const [stmt, ref] of droppedFkRefs) {
        if (ref === table && stmt !== r.index && stmt > r.index) {
          (before.get(r.index) ?? before.set(r.index, new Set()).get(r.index))?.add(stmt);
          issues.push({ stmt: r.index, message: `Statement ${r.index + 1} drops ${table}, but statement ${stmt + 1} (which removes a foreign key pointing at it) runs later. Move statement ${stmt + 1} first.` });
        }
      }
    }
  }
  // Stable topological sort (Kahn) that prefers script order.
  const placed: number[] = [];
  const remaining = new Set(scriptOrder);
  while (remaining.size) {
    const pick = [...remaining].find((i) => [...(before.get(i) ?? [])].every((d) => !remaining.has(d))) ?? [...remaining][0];
    if (pick === undefined) break;
    placed.push(pick);
    remaining.delete(pick);
  }
  void n;
  return { scriptOrder, suggestedOrder: placed, issues, changed: placed.some((v, i) => v !== scriptOrder[i]) };
}
