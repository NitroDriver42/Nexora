import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";

/**
 * Taal per gebruiker (ADR 0021): English kiezen in Instellingen zet het cookie en het profiel, de keuze gaat mee
 * naar een nieuwe browser, en de schermen hebben in het Engels geen axe-fouten.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const ROUTES = [
  "/dashboard", "/infrastructure", "/infrastructure/environment", "/infrastructure/monitoring", "/infrastructure/network",
  "/infrastructure/software", "/infrastructure/history", "/infrastructure/discovery", "/infrastructure/network-scan",
  "/topology", "/alerts", "/alerts/rules", "/alerts/maintenance", "/risks", "/automation", "/assistant", "/audit",
  "/access", "/integrations", "/settings",
];

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await page.waitForURL(/\/dashboard/);
}

test.describe("taal per gebruiker", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(240_000);

  test("English blijft bewaard in een nieuwe browser en de schermen zijn toegankelijk", async ({ browser }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `taal-${Date.now()}@example.test`;
    const password = "Taal-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Taal BV" });
    if (org.error) throw org.error;
    const sandbox = await supabase.rpc("create_demo_organization", { p_org: org.data as string });
    if (sandbox.error) throw sandbox.error;

    // Nederlands is de standaard.
    const first = await browser.newContext();
    const page = await first.newPage();
    await login(page, email, password);
    await expect(page.locator("html")).toHaveAttribute("lang", "nl");
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Instellingen" })).toBeVisible();
    await page.getByRole("radio", { name: /English/ }).click();
    await page.waitForLoadState("load");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /English/ })).toHaveAttribute("aria-checked", "true");
    expect((await first.cookies()).find((cookie) => cookie.name === "nexora_locale")?.value).toBe("en");
    await first.close();

    // Een nieuwe browser zonder cookie: het profiel bepaalt de taal na inloggen.
    const second = await browser.newContext();
    const again = await second.newPage();
    await login(again, email, password);
    await expect(again.locator("html")).toHaveAttribute("lang", "en");
    await expect(again.getByRole("navigation", { name: "Main navigation" })).toBeVisible();

    // Toegankelijkheid in het Engels, in de demo met data.
    await again.getByRole("button", { name: "Demo", exact: true }).click();
    await again.waitForURL(/gewisseld=demo/, { timeout: 30_000 });
    for (const route of ROUTES) {
      await again.goto(route);
      await expect(again.locator("html")).toHaveAttribute("lang", "en");
      const results = await new AxeBuilder({ page: again }).analyze();
      expect(results.violations.map((violation) => `${route}: ${violation.id} (${violation.nodes.length}×)`)).toEqual([]);
    }

    // Terug naar Nederlands.
    await again.goto("/settings");
    await again.getByRole("radio", { name: /Nederlands/ }).click();
    await expect(again.getByRole("heading", { level: 1, name: "Instellingen" })).toBeVisible();
    await expect(again.locator("html")).toHaveAttribute("lang", "nl");
    await second.close();
  });
});
