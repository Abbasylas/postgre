"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getExampleMigration = exports.EXAMPLE_MIGRATIONS = void 0;
const app_versions_1 = require("./app-versions");
exports.EXAMPLE_MIGRATIONS = [
    { id: "add-nullable-column", name: "Add a nullable column", summary: "The textbook safe change.", schemaId: "ecommerce",
        sql: `ALTER TABLE users ADD COLUMN last_login_at timestamptz;\n` },
    { id: "rename-column", name: "Rename a column (direct)", summary: "Rename articles.title to summary in one step while two app versions overlap.", schemaId: "blog",
        sql: `ALTER TABLE articles RENAME COLUMN title TO summary;\n`, appVersions: app_versions_1.BLOG_APP_VERSIONS, rollout: app_versions_1.DIRECT_RENAME_STAGES },
    { id: "drop-referenced-table", name: "Drop a table referenced by a foreign key", summary: "Dropping users while orders still points at it.", schemaId: "ecommerce",
        sql: `DROP TABLE users;\n` },
    { id: "add-not-null", name: "Add a NOT NULL constraint", summary: "Makes users.phone mandatory.", schemaId: "ecommerce",
        sql: `ALTER TABLE users ALTER COLUMN phone SET NOT NULL;\n` },
    { id: "change-column-type", name: "Change integer column types", summary: "Widen products.price_cents to numeric and narrow payments.amount_cents to smallint.", schemaId: "ecommerce",
        sql: `ALTER TABLE products ALTER COLUMN price_cents TYPE numeric(12,2);\nALTER TABLE payments ALTER COLUMN amount_cents TYPE smallint;\n` },
    { id: "add-unique", name: "Add a unique constraint", summary: "Requires usernames to be unique across existing rows.", schemaId: "ecommerce",
        sql: `ALTER TABLE users ADD CONSTRAINT users_username_key UNIQUE (username);\n` },
    { id: "add-index", name: "Add an index (blocking vs concurrent)", summary: "A plain index, then a concurrent one inside a transaction block.", schemaId: "ecommerce",
        sql: `CREATE INDEX orders_placed_at_idx ON orders (placed_at);\n\nBEGIN;\nCREATE INDEX CONCURRENTLY payments_order_id_idx ON payments (order_id);\nCOMMIT;\n` },
    { id: "drop-foreign-key", name: "Remove a foreign key", summary: "Drops the cascade relationship between order_items and orders.", schemaId: "ecommerce",
        sql: `ALTER TABLE order_items DROP CONSTRAINT order_items_order_id_fkey;\n` },
    { id: "split-table", name: "Split a table into two", summary: "Moves contact details of users into user_profiles, backfills, then drops the old columns.", schemaId: "ecommerce",
        sql: `CREATE TABLE user_profiles (\n  user_id bigint PRIMARY KEY REFERENCES users (id),\n  phone varchar(32),\n  display_name text\n);\n\nINSERT INTO user_profiles (user_id, phone, display_name)\nSELECT id, phone, display_name FROM users;\n\nALTER TABLE users DROP COLUMN phone;\nALTER TABLE users DROP COLUMN display_name;\n` },
    { id: "mixed", name: "Safe and dangerous statements together", summary: "A realistic mix, including a function and a DO block the engine cannot analyse.", schemaId: "ecommerce",
        sql: `ALTER TABLE products ADD COLUMN archived boolean NOT NULL DEFAULT false;\nCREATE INDEX products_name_idx ON products (name);\nUPDATE orders SET status = 'cancelled';\nALTER TABLE payments DROP COLUMN provider;\nCREATE FUNCTION touch_updated_at() RETURNS trigger AS $$ BEGIN NEW.paid_at = now(); RETURN NEW; END $$ LANGUAGE plpgsql;\nDO $$ BEGIN PERFORM 1; END $$;\nDROP TABLE order_items CASCADE;\n` },
    { id: "rename-staged", name: "Rename a column (staged rollout)", summary: "The same rename as an expand → dual-write → backfill → contract sequence across five releases.", schemaId: "blog",
        sql: `ALTER TABLE articles ADD COLUMN summary text;\nALTER TABLE articles ALTER COLUMN title DROP NOT NULL;\nUPDATE articles SET summary = title WHERE summary IS NULL;\nALTER TABLE articles DROP COLUMN title;\n`, appVersions: app_versions_1.BLOG_APP_VERSIONS, rollout: app_versions_1.STAGED_RENAME_STAGES },
];
const getExampleMigration = (id) => exports.EXAMPLE_MIGRATIONS.find((m) => m.id === id);
exports.getExampleMigration = getExampleMigration;
