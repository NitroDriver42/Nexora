import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("login toont geen open redirect voor een externe next-waarde", async ({ page }) => {
  await page.goto("/login?next=https://evil.example");
  const next = page.locator('input[name="next"]');
  await expect(next).toHaveValue("/dashboard");
});

test("auth callback ignoreert een externe next-waarde", async ({ request }) => {
  const response = await request.get("/auth/callback?next=//evil.example", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).not.toContain("evil.example");
});

test("security headers zijn aanwezig", async ({ request }) => {
  const response = await request.get("/login");
  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(response.headers()["permissions-policy"]).toContain("camera=()");
});

test("themawissel Aero/Console en systeemdonker werkt", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "aero");

  await page.evaluate(() => {
    localStorage.setItem("skin", "console");
    localStorage.setItem("theme", "dark");
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-skin", "console");
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("login heeft geen axe-violations", async ({ page }) => {
  await page.goto("/login");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
