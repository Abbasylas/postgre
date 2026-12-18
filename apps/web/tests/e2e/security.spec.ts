import { expect, test, type Page } from "@playwright/test";

/** Collects every CSP violation the browser reports, on every page it opens. */
async function trackViolations(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);

test("pages send a nonce-based CSP, with a fresh nonce per request", async ({ request }) => {
  const a = (await request.get("/dashboard")).headers()["content-security-policy"] ?? "";
  const b = (await request.get("/dashboard")).headers()["content-security-policy"] ?? "";
  const script = (csp: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src")) ?? "";
  expect(script(a)).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
  expect(script(a)).toContain("'strict-dynamic'");
  expect(script(a)).not.toContain("'unsafe-inline'");
  expect(script(a)).not.toContain("'unsafe-eval'");
  expect(script(a)).not.toBe(script(b));
  for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) expect(a).toContain(d);
  const h = (await request.get("/")).headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin");
});

test("the whole app runs under the CSP without a single violation", async ({ page }) => {
  test.setTimeout(90_000);
  await trackViolations(page);
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && /content security policy|refused to/i.test(m.text()) && errors.push(m.text()));
  await page.goto("/projects");
  await page.getByRole("link", { name: /Blog/ }).first().click();
  await page.waitForURL(/\/projects\/[^/]+$/);
  const project = new URL(page.url()).pathname;
  await page.getByRole("link", { name: /rename/i }).first().click();
  await page.waitForURL(/\/migrations\//);
  const migration = new URL(page.url()).pathname;
  for (const path of ["/", "/dashboard", "/projects", "/settings", project, `${project}/schema`, migration]) {
    await page.goto(path);
    if (path === migration) {
      await page.locator(".cm-content").waitFor(); // CodeMirror (injects styles)
      for (const tab of ["Findings", "Diff", "Rollout", "Rollback", "Rehearsal", "Report"]) await page.getByRole("tab", { name: tab }).click();
    } else if (path.endsWith("/schema")) {
      await page.locator(".react-flow").waitFor({ state: "attached" }); // schema map (React Flow + ELK worker)
      await page.waitForTimeout(500);
    }
    expect(await violations(page), path).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("injected markup cannot run script", async ({ page }) => {
  // Simulate a stored-XSS bug: the server's HTML arrives with an extra inline <script> and an inline event handler
  // that carry no nonce. (Scripts a page's own trusted code creates are allowed by 'strict-dynamic'; parser-inserted
  // inline ones are not.) Playwright's own evaluate() bypasses CSP, so the payload has to ride in the document.
  await trackViolations(page);
  await page.route("**/dashboard", async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace("</body>", `<script>window.__pwn = 1</script><img src="x" onerror="window.__pwn = 2"></body>`);
    await route.fulfill({ response: res, body });
  });
  await page.goto("/dashboard");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
  const v = await violations(page);
  expect(v.some((x) => x.startsWith("script-src"))).toBe(true);
});
