import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// In the CI sandbox the pre-installed Chromium may not match this Playwright version: use it explicitly when present.
const SANDBOX_CHROMIUM = "/opt/pw-browsers/chromium";

// Starts the built NestJS API and the built Next.js app on private ports. Run `pnpm build` first.
// Demo mode, no database. Chromium is pre-installed in the sandbox (no `playwright install`).
// The /api rewrite target is baked in by `next build` (default http://127.0.0.1:4000), so the API must listen there.
const API_PORT = 4000;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false, // demo data is in memory and shared by the API process
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}`, trace: "off", launchOptions: existsSync(SANDBOX_CHROMIUM) ? { executablePath: SANDBOX_CHROMIUM, args: ["--no-sandbox"] } : {} },
  projects: [
    { name: "desktop-1440", use: { viewport: { width: 1440, height: 900 } } },
    { name: "tablet-834", use: { viewport: { width: 834, height: 1112 } }, grep: /@responsive/ },
    { name: "mobile-390", use: { viewport: { width: 390, height: 844 } }, grep: /@responsive/ },
  ],
  webServer: [
    {
      command: "node ../api/dist/main.js",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { APP_MODE: "demo", RATE_LIMIT_ENABLED: "false", API_PORT: String(API_PORT), API_HOST: "127.0.0.1" },
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec next start -p ${WEB_PORT}`,
      url: `http://127.0.0.1:${WEB_PORT}/`,
      reuseExistingServer: false,
    },
  ],
});
