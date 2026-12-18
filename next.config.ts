import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The PostgreSQL parser ships a WASM binary; load it with native Node resolution.
  serverExternalPackages: ["libpg-query", "pg", "kysely"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
