/**
 * Helpers over the libpg-query AST.
 *
 * The parser returns untyped JSON (a protobuf rendered as objects). `Ast` is deliberately `any`:
 * every handler narrows what it reads, and a typed mirror of the whole PostgreSQL grammar would
 * be thousands of lines that add no safety here. Nothing outside src/lib/sql and
 * src/features/analysis/handlers should touch raw AST nodes.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ast = any;

/** Returns the single key of a wrapper node such as `{ AlterTableStmt: {...} }`. */
export function nodeKind(node: Ast): string {
  return node && typeof node === "object" ? (Object.keys(node)[0] ?? "") : "";
}

export function nodeBody(node: Ast): Ast {
  const k = nodeKind(node);
  return k ? node[k] : undefined;
}

/** `[{String:{sval:'a'}},{String:{sval:'b'}}]` → `['a','b']`. Accepts a `List` wrapper too. */
export function nameParts(list: Ast): string[] {
  const items: Ast[] = Array.isArray(list) ? list : (list?.List?.items ?? []);
  return items.map((i) => i?.String?.sval).filter((s: unknown): s is string => typeof s === "string");
}

export interface QualifiedName {
  schema?: string;
  name: string;
}

export function rangeVar(rv: Ast): QualifiedName {
  return { schema: rv?.schemaname || undefined, name: rv?.relname ?? "" };
}

export function partsToQualified(parts: string[]): QualifiedName {
  if (parts.length >= 2) return { schema: parts[parts.length - 2], name: parts[parts.length - 1] ?? "" };
  return { name: parts[0] ?? "" };
}

export interface TypeRef {
  /** Canonical base name, e.g. `integer`, `varchar`, `numeric`, or a user type like `public.status`. */
  base: string;
  mods: number[];
  /** Number of array dimensions (0 = not an array). */
  array: number;
}

const BUILTIN_ALIASES: Record<string, string> = {
  int4: "integer",
  int: "integer",
  int8: "bigint",
  int2: "smallint",
  bool: "boolean",
  float8: "double precision",
  float4: "real",
  bpchar: "char",
  character: "char",
  timestamptz: "timestamptz",
  timetz: "timetz",
};

const SERIALS: Record<string, string> = { serial: "integer", serial4: "integer", bigserial: "bigint", serial8: "bigint", smallserial: "smallint", serial2: "smallint" };

export function isSerialName(name: string): boolean {
  return name in SERIALS;
}

export function typeFromAst(tn: Ast): TypeRef {
  const parts = nameParts(tn?.names);
  const isCatalog = parts[0] === "pg_catalog";
  const rest = isCatalog ? parts.slice(1) : parts;
  let base = rest.join(".");
  if (rest.length === 1) {
    const only = rest[0] ?? "";
    base = SERIALS[only] ?? BUILTIN_ALIASES[only] ?? only;
  }
  const mods: number[] = (tn?.typmods ?? [])
    .map((m: Ast) => m?.A_Const?.ival?.ival ?? (m?.A_Const && "ival" in m.A_Const ? 0 : undefined))
    .filter((n: unknown): n is number => typeof n === "number");
  const array = Array.isArray(tn?.arrayBounds) ? tn.arrayBounds.length : 0;
  return { base, mods: base === "interval" ? [] : mods, array };
}

export function renderType(t: TypeRef): string {
  const mods = t.mods.length ? `(${t.mods.join(",")})` : "";
  return `${t.base}${mods}${"[]".repeat(t.array)}`;
}

/** Splits a rendered type back into base + modifiers (inverse of renderType for the shapes we generate). */
export function parseRenderedType(s: string): TypeRef {
  const m = /^(.*?)(?:\(([\d,\s]+)\))?((?:\[\])*)$/.exec(s.trim());
  const base = m?.[1] ?? s;
  const mods = m?.[2] ? m[2].split(",").map((x) => Number(x.trim())) : [];
  return { base, mods, array: (m?.[3]?.length ?? 0) / 2 };
}

const VOLATILE_FUNCS = new Set(["random", "gen_random_uuid", "uuid_generate_v4", "uuid_generate_v1", "nextval", "clock_timestamp", "timeofday", "setseed", "txid_current"]);

/** Renders the subset of expressions seen in defaults, CHECKs and index predicates. */
export function renderExpr(node: Ast): string {
  if (!node) return "";
  const k = nodeKind(node);
  const b = node[k];
  switch (k) {
    case "A_Const": {
      if (b.isnull) return "NULL";
      if ("ival" in b) return String(b.ival?.ival ?? 0);
      if ("fval" in b) return String(b.fval?.fval ?? "0");
      if ("boolval" in b) return b.boolval?.boolval ? "true" : "false";
      if ("sval" in b) return `'${String(b.sval?.sval ?? "").replace(/'/g, "''")}'`;
      return "NULL";
    }
    case "ColumnRef":
      return nameParts(b.fields).join(".") || "*";
    case "TypeCast":
      return `${renderExpr(b.arg)}::${renderType(typeFromAst(b.typeName))}`;
    case "FuncCall": {
      const n = nameParts(b.funcname).filter((p) => p !== "pg_catalog").join(".");
      return `${n}(${b.agg_star ? "*" : (b.args ?? []).map(renderExpr).join(", ")})`;
    }
    case "A_Expr": {
      const op = nameParts(b.name).join("");
      if (b.kind === "AEXPR_IN") return `${renderExpr(b.lexpr)} ${op === "<>" ? "NOT IN" : "IN"} (${(b.rexpr?.List?.items ?? []).map(renderExpr).join(", ")})`;
      if (b.kind === "AEXPR_LIKE") return `${renderExpr(b.lexpr)} ${op === "!~~" ? "NOT LIKE" : "LIKE"} ${renderExpr(b.rexpr)}`;
      if (b.kind === "AEXPR_BETWEEN") return `${renderExpr(b.lexpr)} BETWEEN ${(b.rexpr?.List?.items ?? []).map(renderExpr).join(" AND ")}`;
      return `${renderExpr(b.lexpr)} ${op} ${renderExpr(b.rexpr)}`.trim();
    }
    case "BoolExpr": {
      const args = (b.args ?? []).map(renderExpr);
      if (b.boolop === "NOT_EXPR") return `NOT ${args[0] ?? ""}`;
      return args.map((a: string) => (args.length > 1 ? `(${a})` : a)).join(b.boolop === "OR_EXPR" ? " OR " : " AND ");
    }
    case "NullTest":
      return `${renderExpr(b.arg)} IS ${b.nulltesttype === "IS_NOT_NULL" ? "NOT " : ""}NULL`;
    case "SQLValueFunction": {
      const map: Record<string, string> = { SVFOP_CURRENT_TIMESTAMP: "CURRENT_TIMESTAMP", SVFOP_CURRENT_DATE: "CURRENT_DATE", SVFOP_CURRENT_TIME: "CURRENT_TIME", SVFOP_CURRENT_USER: "CURRENT_USER", SVFOP_LOCALTIMESTAMP: "LOCALTIMESTAMP" };
      return map[b.op] ?? "CURRENT_TIMESTAMP";
    }
    case "CoalesceExpr":
      return `COALESCE(${(b.args ?? []).map(renderExpr).join(", ")})`;
    case "ParamRef":
      return `$${b.number}`;
    case "SubLink":
      return "(subquery)";
    default:
      return `<${k}>`;
  }
}

/** True when a default/expression calls a volatile function (forces a table rewrite when adding a column). */
export function isVolatileExpr(node: Ast): boolean {
  let found = false;
  walk(node, (n, kind) => {
    if (kind === "FuncCall") {
      const fn = nameParts(n.funcname).pop() ?? "";
      if (VOLATILE_FUNCS.has(fn)) found = true;
    }
  });
  return found;
}

/** Depth-first walk over every wrapper node in a subtree. */
export function walk(node: Ast, visit: (body: Ast, kind: string) => void): void {
  if (Array.isArray(node)) {
    for (const n of node) walk(n, visit);
    return;
  }
  if (!node || typeof node !== "object") return;
  const keys = Object.keys(node);
  if (keys.length === 1 && /^[A-Z]/.test(keys[0] ?? "")) {
    const kind = keys[0] as string;
    visit(node[kind], kind);
  }
  for (const k of keys) walk(node[k], visit);
}

/** Collects `ColumnRef` identifiers (unqualified or qualified) in a subtree. */
export function columnRefs(node: Ast): string[][] {
  const out: string[][] = [];
  walk(node, (b, kind) => {
    if (kind === "ColumnRef") {
      const parts = nameParts(b.fields);
      if (parts.length) out.push(parts);
    }
  });
  return out;
}
