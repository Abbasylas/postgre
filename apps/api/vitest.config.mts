import { defineConfig } from "vitest/config";

// Nest providers use explicit @Inject(...) tokens, so no decorator-metadata transform is needed under esbuild.
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/integration/repositories.postgres.test.ts", "node_modules/**"], environment: "node", testTimeout: 20000 },
  esbuild: { target: "es2022", tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } },
});
