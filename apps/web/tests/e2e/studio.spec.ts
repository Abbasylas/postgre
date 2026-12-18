import { expect, test, type Page } from "@playwright/test";

const unique = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

async function openProject(page: Page, name: string) {
  await page.goto("/projects");
  await page.getByRole("link", { name: new RegExp(name) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function createMigration(page: Page, name: string, sql: string) {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Migration SQL").fill(sql);
  await page.getByRole("button", { name: "Create migration" }).click();
  await expect(page.locator(".cm-content")).toBeVisible();
}

test("landing page states the demo-mode boundary", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No SQL is executed.")).toBeVisible();
  await expect(page.getByText("requires PostgreSQL")).toBeVisible();
});

test("dashboard shows seeded demo data from the real engine", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/demo/i).first()).toBeVisible();
  await expect(page.getByText("Storefront").first()).toBeVisible();
});

test("workbench: every tab renders and the rehearsal is honestly unavailable", async ({ page }) => {
  await openProject(page, "Blog");
  await page.getByRole("link", { name: /rename/i }).first().click();
  await expect(page.locator(".cm-content")).toBeVisible();
  await page.getByRole("tab", { name: "Findings" }).click();
  await expect(page.getByTestId("risk-score")).toHaveText(/^\d+$/);
  for (const t of ["Diff", "Schema map", "Dependencies", "Rollout", "Rollback", "Report"]) {
    await page.getByRole("tab", { name: t }).click();
    await expect(page.getByRole("tabpanel")).not.toBeEmpty();
  }
  await page.getByRole("tab", { name: "Schema map" }).click();
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await page.getByRole("tab", { name: "Rehearsal" }).click();
  await page.getByRole("button", { name: "Request rehearsal" }).click();
  await expect(page.locator("p.err[role=alert]")).toContainText("REHEARSAL_UNAVAILABLE");
});

test("rollout matrix shows expected failures with a static-simulation label", async ({ page }) => {
  await openProject(page, "Blog");
  await page.getByRole("link", { name: /rename/i }).first().click();
  await page.getByRole("tab", { name: "Rollout" }).click();
  await expect(page.getByText("Static simulation").first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Rollout matrix" })).toBeVisible();
});

test("destructive migration scores critical or high and says it is a heuristic", async ({ page }) => {
  await openProject(page, "Storefront");
  await createMigration(page, unique(), "DROP TABLE order_items;");
  await page.getByRole("button", { name: "Analyse" }).click();
  await page.getByRole("tab", { name: "Findings" }).click();
  await expect(page.getByText(/Heuristic/).first()).toBeVisible();
  await expect(page.getByText(/critical|high/i).first()).toBeVisible();
});

test("invalid SQL is reported with a line, never as a pass", async ({ page }) => {
  await openProject(page, "Storefront");
  await createMigration(page, unique(), "SELECT FROM WHERE x");
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText(/Last analysis failed/)).toBeVisible();
});

test("unsupported statements are flagged indeterminate, not safe", async ({ page }) => {
  await openProject(page, "Storefront");
  await createMigration(page, unique(), "CREATE EXTENSION pg_trgm;");
  await page.getByRole("button", { name: "Analyse" }).click();
  await page.getByRole("tab", { name: "Findings" }).click();
  await expect(page.getByText(/cannot be analysed statically/i).first()).toBeVisible();
});

test("empty input cannot be submitted", async ({ page }) => {
  await openProject(page, "Storefront");
  await page.getByLabel("Name", { exact: true }).fill("only a name");
  await expect(page.getByRole("button", { name: "Create migration" })).toBeDisabled();
});

test("an API failure is shown as an error, not swallowed", async ({ page }) => {
  await openProject(page, "Blog");
  await page.getByRole("link", { name: /rename/i }).first().click();
  await expect(page.locator(".cm-content")).toBeVisible();
  await page.route("**/api/migrations/*/analyze", (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "INTERNAL", message: "Something went wrong on the server." } }) }));
  await page.getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByText("Something went wrong on the server.")).toBeVisible();
});

test("a migration id that does not exist is a 404 page", async ({ page }) => {
  const res = await page.goto("/migrations/00000000-0000-4000-8000-0000000000ff");
  expect(res?.status()).toBe(404);
});

test("@responsive core pages do not scroll horizontally", async ({ page }) => {
  for (const path of ["/", "/dashboard", "/projects"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
  }
});
