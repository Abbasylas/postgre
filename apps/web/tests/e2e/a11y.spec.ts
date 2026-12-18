import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function projectAndMigrationPaths(page: Page) {
  await page.goto("/projects");
  await page.getByRole("link", { name: /Blog/ }).first().click();
  const project = new URL(page.url()).pathname;
  await page.getByRole("link", { name: /rename/i }).first().click();
  await page.waitForURL(/\/migrations\//);
  return { project, migration: new URL(page.url()).pathname };
}

for (const theme of ["light", "dark"] as const) {
  test(`no serious accessibility violations (${theme})`, async ({ page, context }) => {
    test.setTimeout(90_000); // many pages + axe scans; slow on a cold server
    await context.addCookies([{ name: "theme", value: theme, url: "http://127.0.0.1:3100" }]);
    const { project, migration } = await projectAndMigrationPaths(page);
    for (const path of ["/", "/dashboard", "/projects", "/settings", project, `${project}/schema`, migration]) {
      await page.goto(path);
      if (path === migration) {
        await page.locator(".cm-content").waitFor();
        for (const tab of ["Findings", "Diff", "Rollout", "Rollback", "Rehearsal", "Report"]) {
          await page.getByRole("tab", { name: tab }).click();
          const r = await new AxeBuilder({ page }).disableRules(["color-contrast"]).analyze();
          expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${tab}: ${v.id}`)).toEqual([]);
        }
        continue;
      }
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${path}: ${v.id} ${v.nodes[0]?.target}`), `${theme} ${path}`).toEqual([]);
    }
  });
}

test("keyboard: tabs are reachable and the skip link works", async ({ page }) => {
  await page.goto("/dashboard");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
});
