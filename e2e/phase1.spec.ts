import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("login toont geen open redirect voor een externe next-waarde", async ({ page }) => {
  await page.goto("/login?next=https://evil.example");
  const next = page.locator('input[name="next"]');
  await expect(next).toHaveValue("/dashboard");
});

test("auth callback ignoreert een externe next-waarde en blijft op hetzelfde adres", async ({ request, baseURL }) => {
  const response = await request.get("/auth/callback?next=//evil.example", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  const location = response.headers().location;
  expect(location).not.toContain("evil.example");
  // Terug naar het adres van het verzoek, niet naar de hostnaam van de server (ADR 0024).
  expect(new URL(location, baseURL).origin).toBe(new URL(baseURL!).origin);
});

test("security headers zijn aanwezig", async ({ request }) => {
  const response = await request.get("/login");
  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(response.headers()["permissions-policy"]).toContain("camera=()");
});

test.describe("weergave Systeem/Licht/Donker (§12)", () => {
  const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
  const setMode = (context: import("@playwright/test").BrowserContext, value: string) =>
    context.addCookies([{ name: "nexora_theme", value, url: base }]);

  test("zonder keuze volgt de pagina het systeem", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "system");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("Licht en Donker staan al in de server-HTML (geen flits) en winnen van het systeem", async ({ page, context, request }) => {
    const dark = await request.get("/login", { headers: { cookie: "nexora_theme=dark" } });
    expect(await dark.text()).toMatch(/<html[^>]*class="dark"/);
    await setMode(context, "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("een ongeldige waarde in het cookie valt terug op Systeem", async ({ page, context }) => {
    await setMode(context, "aero");
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-mode", "system");
  });
});

test("login heeft geen axe-violations", async ({ page }) => {
  await page.goto("/login");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
