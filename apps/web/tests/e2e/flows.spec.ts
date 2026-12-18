import { expect, test } from "@playwright/test";

const unique = () => `e2e-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

test("create a project, import a pasted schema, create and analyse a migration", async ({ page }) => {
  const name = unique();
  await page.goto("/projects");
  await page.getByRole("button", { name: /New project/ }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  // Migrations cannot be created before a baseline exists.
  await page.getByRole("tab", { name: /Paste/ }).click();
  await page.getByLabel(/CREATE TABLE/).fill("CREATE TABLE t (id int PRIMARY KEY, v text);");
  await page.getByRole("button", { name: "Import schema" }).click();
  await expect(page.getByText(/v1/).first()).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill("add col");
  await page.getByLabel("Migration SQL").fill("ALTER TABLE t ADD COLUMN c int;");
  await page.getByRole("button", { name: "Create migration" }).click();
  await expect(page.locator(".cm-content")).toBeVisible();
  await page.getByRole("button", { name: "Analyse" }).click();
  await page.getByRole("tab", { name: "Findings" }).click();
  await expect(page.getByTestId("risk-score")).toBeVisible();
});

test("a baseline with a syntax error is rejected with a message", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: /New project/ }).click();
  await page.getByLabel("Name", { exact: true }).fill(unique());
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByRole("tab", { name: /Paste/ }).click();
  await page.getByLabel(/CREATE TABLE/).fill("CREATE TABEL oops (");
  await page.getByRole("button", { name: "Import schema" }).click();
  await expect(page.locator("p.err[role=alert]")).toBeVisible();
});

test("rollout editor: saving a stage plan re-runs the analysis", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("link", { name: /Blog/ }).first().click();
  await page.getByRole("link", { name: /rename/i }).first().click();
  await page.getByRole("tab", { name: "Rollout" }).click();
  await page.getByRole("button", { name: "Add stage" }).click();
  await page.getByRole("button", { name: "Save and re-analyse" }).click();
  await expect(page.getByRole("button", { name: "Save and re-analyse" })).toBeDisabled();
  await expect(page.getByRole("table", { name: "Rollout matrix" })).toBeVisible();
});

test("report exports are served with the right types and the HTML is self-contained and escaped", async ({ page, request }) => {
  await page.goto("/projects");
  await page.getByRole("link", { name: /Blog/ }).first().click();
  await page.getByRole("link", { name: /rename/i }).first().click();
  await page.waitForURL(/\/migrations\//);
  const id = page.url().split("/migrations/")[1]!;
  const html = await request.get(`/api/migrations/${id}/report?format=html`);
  expect(html.headers()["content-type"]).toContain("text/html");
  const body = await html.text();
  expect(body).toContain("static analysis");
  expect(body).toContain("Content-Security-Policy");
  expect(body).not.toMatch(/<script/i);
  expect((await request.get(`/api/migrations/${id}/report?format=sql`)).ok()).toBe(true);
  expect((await request.get(`/api/migrations/${id}/report?format=json`)).ok()).toBe(true);
});

test("every internal link on the main pages resolves", async ({ page, request }) => {
  const seen = new Set<string>();
  for (const start of ["/", "/dashboard", "/projects", "/settings"]) {
    await page.goto(start);
    const hrefs = await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
    for (const h of hrefs) {
      if (h.startsWith("/api/") || seen.has(h)) continue;
      seen.add(h);
      const res = await request.get(h);
      expect(res.status(), `${start} → ${h}`).toBeLessThan(400);
    }
  }
  expect(seen.size).toBeGreaterThan(5);
});
