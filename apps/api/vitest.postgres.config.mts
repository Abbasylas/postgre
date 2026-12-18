import { defineConfig } from "vitest/config";

// Database-backed suite: `pnpm test:postgres` with TEST_DATABASE_URL set. Not part of the default `pnpm test`.
export default defineConfig({
  test: { include: ["tests/integration/repositories.postgres.test.ts", "tests/integration/rehearsal.postgres.test.ts", "tests/integration/auth.postgres.test.ts", "tests/integration/google.postgres.test.ts", "tests/integration/database-files.postgres.test.ts"], testTimeout: 20_000, fileParallelism: false },
  esbuild: { target: "es2022", tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } },
});
