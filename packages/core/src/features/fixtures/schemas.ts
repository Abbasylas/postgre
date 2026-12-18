/** Example baseline schemas. They are plain DDL: the engine parses them like any imported schema. */
export interface ExampleSchema {
  id: string;
  name: string;
  description: string;
  pgVersion: number;
  sql: string;
}

export const EXAMPLE_SCHEMAS: ExampleSchema[] = [
  {
    id: "ecommerce",
    name: "E-commerce shop",
    description: "Users, products, orders, order items and payments with foreign keys, an enum, sequences, indexes and a reporting view.",
    pgVersion: 16,
    sql: `CREATE TYPE order_status AS ENUM ('pending', 'paid', 'shipped', 'cancelled');

CREATE TABLE users (
  id bigserial PRIMARY KEY,
  email varchar(255) NOT NULL,
  username varchar(64),
  phone varchar(32),
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email)
);

CREATE TABLE products (
  id bigserial PRIMARY KEY,
  sku text NOT NULL UNIQUE,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users (id),
  status order_status NOT NULL DEFAULT 'pending',
  total integer NOT NULL DEFAULT 0,
  placed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  id bigserial PRIMARY KEY,
  order_id bigint NOT NULL,
  product_id bigint NOT NULL REFERENCES products (id),
  quantity integer NOT NULL CHECK (quantity > 0),
  CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);

CREATE TABLE payments (
  id bigserial PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES orders (id),
  amount_cents integer NOT NULL,
  provider text NOT NULL,
  paid_at timestamptz
);

CREATE INDEX orders_user_id_idx ON orders (user_id);
CREATE INDEX order_items_order_id_idx ON order_items (order_id);

CREATE VIEW order_totals AS
  SELECT o.id AS order_id, o.user_id, o.total, count(i.id) AS item_count
  FROM orders o
  LEFT JOIN order_items i ON i.order_id = o.id
  GROUP BY o.id, o.user_id, o.total;
`,
  },
  {
    id: "blog",
    name: "Blog",
    description: "Authors, articles and comments. The articles table matches the rename-column rollout scenario.",
    pgVersion: 16,
    sql: `CREATE TABLE authors (
  id serial PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE articles (
  id serial PRIMARY KEY,
  author_id integer REFERENCES authors (id),
  title text NOT NULL,
  body text,
  published_at timestamptz
);

CREATE TABLE comments (
  id bigserial PRIMARY KEY,
  article_id integer NOT NULL REFERENCES articles (id),
  body text NOT NULL
);

CREATE INDEX comments_article_id_idx ON comments (article_id);
`,
  },
];

export const getExampleSchema = (id: string): ExampleSchema | undefined => EXAMPLE_SCHEMAS.find((s) => s.id === id);
