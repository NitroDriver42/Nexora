import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";

/**
 * Laadindicator (ADR 0022): een andere pagina laden toont de indicator over de werkruimte tot het adres verandert,
 * een filter of anker op dezelfde pagina niet, en een knop met een server-actie laat zien dat hij bezig is.
 * Verzoeken worden in de test vertraagd; anders is een lokale pagina sneller dan de 150 ms waarna de sluier verschijnt.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function slowDown(page: Page, match: (headers: Record<string, string>) => boolean, ms: number) {
  let active = true;
  await page.route("**/*", (route) => {
    if (active && match(route.request().headers())) setTimeout(() => { route.continue().catch(() => {}); }, ms);
    else route.continue().catch(() => {});
  });
  return () => { active = false; };
}

test.describe("laadindicator", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(120_000);

  test("navigatie, toegankelijkheid en een bezige knop", async ({ page }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `laden-${Date.now()}@example.test`;
    const password = "Laden-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Laden BV" });
    if (org.error) throw org.error;

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);
    await page.waitForLoadState("networkidle");

    const loader = page.locator(".route-loader");
    const status = page.getByRole("status").filter({ hasText: "Gegevens ophalen…" });
    await expect(loader).toBeHidden();

    // Een andere pagina: de indicator verschijnt, is toegankelijk en verdwijnt zodra de pagina er is.
    const fast = await slowDown(page, (h) => h["rsc"] === "1" && !h["next-router-prefetch"], 2_500);
    await page.locator(".sidebar a[href='/risks']").click();
    await expect(loader).toBeVisible();
    // Pas na het infaden meten: halfdoorzichtig heeft het onderschrift tijdelijk minder contrast.
    await expect(loader).toHaveCSS("opacity", "1");
    await expect(status).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("data-busy", "");
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    await page.waitForURL(/\/risks/);
    await expect(loader).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: "Risico's" })).toBeVisible();
    fast();

    // Hetzelfde adres met alleen een anker: niets te laden.
    await page.evaluate(() => {
      const a = document.createElement("a");
      a.href = "#boven"; a.textContent = "Naar boven"; a.id = "anker-test";
      document.querySelector("main")?.append(a);
    });
    await page.locator("#anker-test").click();
    await expect(page.locator("html")).not.toHaveAttribute("data-navigating", "");

    // Een knop met een server-actie: bezig, uitgeschakeld en het logo pulseert.
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    const done = await slowDown(page, (h) => !!h["next-action"], 2_000);
    const save = page.getByRole("button", { name: "Opslaan" }).first();
    await save.click();
    await expect(save).toHaveAttribute("aria-busy", "true");
    await expect(save).toHaveClass(/is-pending/);
    await expect(page.locator("html")).toHaveAttribute("data-busy", "");
    await expect(save).not.toHaveAttribute("aria-busy", "true", { timeout: 20_000 });
    done();
    await expect(page.locator("html")).not.toHaveAttribute("data-busy", "", { timeout: 5_000 });
  });
});
