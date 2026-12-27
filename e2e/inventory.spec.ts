import { test, expect, type Page } from "@playwright/test";
import { createTestUser, hasSupabaseEnv, MISSING_ENV } from "./users";

/**
 * Fase 5 (master prompt §7 en §19): één inventaris met filters in de URL, oude routes die doorverwijzen,
 * en een topologiekaart waarop de Delete-toets nooit iets verwijdert.
 */

async function loginInDemo(page: Page) {
  const email = `inventaris-${Date.now()}@example.test`;
  const password = "Inventaris-wachtwoord-1";
  const supabase = await createTestUser(email, password);
  const org = await supabase.rpc("create_organization", { p_name: "Inventaris BV" });
  if (org.error) throw org.error;
  const sandbox = await supabase.rpc("create_demo_organization", { p_org: org.data as string });
  if (sandbox.error) throw sandbox.error;
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.waitForURL(/gewisseld=demo/, { timeout: 30_000 });
}

test.describe("inventaris en topologie", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(180_000);

  test("oude routes, URL-filters en een veilige kaart", async ({ page }) => {
    await loginInDemo(page);

    // Oude adressen komen uit op de samengevoegde inventaris.
    for (const [from, to] of [["/components", /\/infrastructure\/environment$/], ["/hardware", /\/infrastructure\/environment\?hardware=1$/], ["/infrastructure/topology", /\/topology$/]] as const) {
      await page.goto(from);
      expect(page.url(), from).toMatch(to);
    }

    // Filters en sortering staan in de URL; ongeldige waarden vallen terug op de standaard.
    await page.goto("/infrastructure/environment?type=server&sort=name&dir=desc");
    await expect(page.getByRole("search").getByRole("combobox", { name: "Type" })).toHaveValue("server");
    await expect(page.locator("th[aria-sort='descending']")).toHaveCount(1);
    await page.goto("/infrastructure/environment?type=bestaat-niet&sort=constructor&page=-4");
    await expect(page.getByRole("table")).toBeVisible();

    // Een apparaat openen en via de tab naar de kaart.
    const first = page.locator("table tbody tr a").first();
    const name = (await first.textContent())!.trim();
    await first.click();
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    await page.getByRole("link", { name: "In topologie" }).click();
    await page.waitForURL(/\/topology\?focus=/);
    await expect(page.getByRole("region", { name: "Geselecteerd apparaat" }).getByRole("heading", { name })).toBeVisible();

    // Delete en Backspace op een geselecteerd apparaat doen niets.
    const nodes = page.locator(".react-flow__node.nx");
    const before = await nodes.count();
    expect(before).toBeGreaterThan(0);
    await nodes.first().click();
    await page.keyboard.press("Delete");
    await page.keyboard.press("Backspace");
    await expect(nodes).toHaveCount(before);
    await page.reload();
    await expect(page.locator(".react-flow__node.nx")).toHaveCount(before);

    // Groeperen staat in de URL en het tekstoverzicht toont dezelfde apparaten.
    await page.getByLabel("Groeperen").selectOption("location");
    await expect.poll(() => new URL(page.url()).searchParams.get("groep")).toBe("location");
    await expect(page.locator(".react-flow__node.nx-group").first()).toBeVisible();
    // Boven 200 knooppunten tekent de kaart alleen wat in beeld is (ADR 0025); het tekstoverzicht toont altijd alles.
    const summary = page.getByText(/Afhankelijkheden als tekst/);
    const total = Number((await summary.textContent())!.match(/\((\d+) apparat/)?.[1]);
    expect(total).toBeGreaterThanOrEqual(before);
    await summary.click();
    await expect(page.locator("details table tbody tr")).toHaveCount(Math.min(total, 500));
  });

  test("garantie: van het overzicht naar de lijst, en bewerken op het apparaat", async ({ page }) => {
    await loginInDemo(page);

    // De demo heeft apparaten waarvan de garantie binnen 90 dagen afloopt; het aantal klopt met de lijst.
    await page.goto("/infrastructure");
    const reading = page.locator(".ribbon-readings").getByRole("link", { name: /^\d+$/ }).and(page.locator("[href*='garantie=binnenkort']"));
    const count = Number(await reading.textContent());
    expect(count).toBeGreaterThan(0);
    await reading.click();
    await page.waitForURL(/garantie=binnenkort/);
    const rows = page.locator("table tbody tr");
    await expect(rows).toHaveCount(count);
    await expect(rows.first()).toContainText("Loopt binnenkort af");

    // Een datum vóór de aanschaf wordt geweigerd; een nieuwe datum haalt het apparaat uit de lijst.
    const name = (await rows.first().getByRole("link").first().textContent())!.trim();
    await rows.first().getByRole("link").first().click();
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    const save = async (date: string) => {
      const until = page.getByLabel("Garantie tot");
      if (!(await until.isVisible())) await page.getByText("Gegevens bewerken").click();
      await until.fill(date);
      await page.getByRole("button", { name: "Gegevens opslaan" }).click();
    };
    await save("2001-01-01");
    await expect(page.getByText("De garantie kan niet eindigen vóór de aanschafdatum.")).toBeVisible();
    await page.locator(".flash").getByRole("button", { name: "Sluiten" }).click();
    await expect(page.locator(".flash")).toHaveCount(0);
    await save("2001-01-01"); // dezelfde fout verschijnt opnieuw
    await expect(page.locator(".flash")).toBeVisible();
    await save("2040-05-01");
    await expect(page.locator(".kv")).toContainText("1 mei 2040");
    await page.goto("/infrastructure/environment?garantie=binnenkort");
    await expect(rows).toHaveCount(count - 1);
    await page.goto("/infrastructure/environment?garantie=verlopen");
    await expect(rows.first()).toContainText("Verlopen");
  });
});
