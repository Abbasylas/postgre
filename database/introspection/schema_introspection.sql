-- Read-only catalog queries for the optional ENABLE_SCHEMA_INTROSPECTION feature..
-- They read pg_catalog / information_schema only and take no locks beyond catalog snapshots.
-- Run only against a database the owner names and for which they supply a read-only connection string.

-- Tables and columns
SELECT c.relnamespace::regnamespace::text AS schema, c.relname AS table, a.attnum, a.attname AS column,
       format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable,
       pg_get_expr(d.adbin, d.adrelid) AS default
FROM pg_class c
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
WHERE c.relkind IN ('r','p') AND c.relnamespace::regnamespace::text NOT IN ('pg_catalog','information_schema','pg_toast')
ORDER BY 1, 2, 3;

-- Constraints
SELECT conrelid::regclass::text AS table, conname, contype, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE connamespace::regnamespace::text NOT IN ('pg_catalog','information_schema')
ORDER BY 1, 2;

-- Indexes
SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1, 2, 3;

-- Views
SELECT schemaname, viewname, definition FROM pg_views
WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1, 2;

-- Approximate table sizes (estimates from pg_class, labelled "estimate" wherever shown; never exact counts).
-- estimated_rows is NULL (unknown) for tables PostgreSQL has not analysed yet; it is never shown as 0.
SELECT c.oid::regclass::text AS table, CASE WHEN c.reltuples < 0 THEN NULL ELSE c.reltuples::bigint END AS estimated_rows, pg_total_relation_size(c.oid) AS total_bytes
FROM pg_class c WHERE c.relkind IN ('r','p') AND c.relnamespace::regnamespace::text NOT IN ('pg_catalog','information_schema','pg_toast');
