import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";

/**
 * Weergave per gebruiker (master prompt §12): de keuze in de app gaat via het profiel mee naar een
 * nieuwe browser, en de kernschermen hebben in Licht, Donker en Windows Vista Aero geen axe-fouten.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await page.waitForURL(/\/dashboard/);
}

test.describe("weergave per gebruiker", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(180_000);

  test("Donker blijft bewaard in een nieuwe browser en de kernschermen zijn toegankelijk", async ({ browser }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `weergave-${Date.now()}@example.test`;
    const password = "Weergave-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Weergave BV" });
    if (org.error) throw org.error;
    const sandbox = await supabase.rpc("create_demo_organization", { p_org: org.data as string });
    if (sandbox.error) throw sandbox.error;

    const first = await browser.newContext({ colorScheme: "light" });
    const page = await first.newPage();
    await login(page, email, password);
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    // De keuze staat alleen nog in Instellingen, niet meer in de bovenbalk (ADR 0019).
    await expect(page.getByRole("banner").getByRole("radio")).toHaveCount(0);
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Donker" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    // Opslaan gebeurt na de wissel; wacht tot het cookie er is.
    await expect.poll(async () => (await first.cookies()).find((cookie) => cookie.name === "nexora_theme")?.value).toBe("dark");
    await first.close();

    const second = await browser.newContext({ colorScheme: "light" });
    const again = await second.newPage();
    await login(again, email, password);
    await expect(again.locator("html")).toHaveAttribute("data-mode", "dark");
    await expect(again.locator("html")).toHaveClass(/dark/);

    // Toegankelijkheid in de demo met data, in Donker en Licht.
    await again.getByRole("button", { name: "Demo", exact: true }).click();
    await again.waitForURL(/gewisseld=demo/, { timeout: 30_000 });
    for (const mode of ["dark", "light", "vista"] as const) {
      await second.addCookies([{ name: "nexora_theme", value: mode, url: new URL(again.url()).origin }]);
      for (const route of ["/dashboard", "/infrastructure/environment", "/infrastructure/monitoring", "/infrastructure/network-scan", "/topology", "/alerts", "/alerts/rules", "/alerts/maintenance"]) {
        await again.goto(route);
        const results = await new AxeBuilder({ page: again }).analyze();
        expect(results.violations.map((violation) => `${mode} ${route}: ${violation.id} (${violation.nodes.length}×)`)).toEqual([]);
      }
    }
    await second.close();
  });

  test("Windows Vista Aero blijft bewaard, wordt nooit donker en heeft in Instellingen een eigen keuze", async ({ browser }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `vista-${Date.now()}@example.test`;
    const password = "Vista-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Vista BV" });
    if (org.error) throw org.error;

    // Een donker systeem mag Vista niet donker maken (ADR 0020).
    const first = await browser.newContext({ colorScheme: "dark" });
    const page = await first.newPage();
    await login(page, email, password);
    await page.goto("/settings");
    await page.getByRole("radio", { name: "Windows Vista Aero" }).click();
    await expect(page.locator("html")).toHaveClass(/vista/);
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expect.poll(async () => (await first.cookies()).find((cookie) => cookie.name === "nexora_theme")?.value).toBe("vista");
    // Terug naar Licht haalt de klasse direct weg.
    await page.getByRole("radio", { name: "Licht" }).click();
    await expect(page.locator("html")).not.toHaveClass(/vista/);
    await page.getByRole("radio", { name: "Windows Vista Aero" }).click();
    await expect.poll(async () => (await first.cookies()).find((cookie) => cookie.name === "nexora_theme")?.value).toBe("vista");
    await first.close();

    const second = await browser.newContext({ colorScheme: "dark" });
    const again = await second.newPage();
    await login(again, email, password);
    await expect(again.locator("html")).toHaveAttribute("data-mode", "vista");
    await expect(again.locator("html")).toHaveClass(/vista/);
    await expect(again.locator("html")).not.toHaveClass(/dark/);
    await second.close();
  });
});
