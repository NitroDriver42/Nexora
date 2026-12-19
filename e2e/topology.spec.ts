import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createTestUser, hasSupabaseEnv, MISSING_ENV } from "./users";

/**
 * Topologie 2.0 (ADR 0025): weergaven, kerncijfers, indelingen, filters in de URL, detailpaneel, contextmenu,
 * meetperiode en grafieken. Draait in een verse demo-omgeving; meetgegevens kunnen ontbreken, de pagina moet dat zeggen.
 */

async function loginInDemo(page: Page) {
  const email = `topologie-${Date.now()}@example.test`;
  const password = "Topologie-wachtwoord-1";
  const supabase = await createTestUser(email, password);
  const org = await supabase.rpc("create_organization", { p_name: "Topologie BV" });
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

const views = (page: Page) => page.getByRole("tablist", { name: "Topologieweergaven" });

test.describe("topologie 2.0", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(240_000);

  test("weergaven, filters, paneel en grafieken", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await loginInDemo(page);

    await page.goto("/topology");
    await expect(views(page).getByRole("tab")).toHaveCount(9);
    await expect(views(page).getByRole("tab", { name: "Overzicht" })).toHaveAttribute("aria-selected", "true");
    const figures = page.getByRole("group", { name: "Kerncijfers" }).getByRole("button");
    await expect(figures).toHaveCount(8);
    const nodes = page.locator(".react-flow__node.nx");
    await expect(nodes.first()).toBeVisible();
    const total = await nodes.count();
    expect(total).toBeGreaterThan(1);
    // Lijnen staan in de DOM (afhankelijkheden uit de demo-dataset).
    await expect(page.locator(".react-flow__edge").first()).toBeAttached();

    // Kerncijfer "Offline" zet het statusfilter.
    await figures.filter({ hasText: "Offline" }).click();
    await expect(page).toHaveURL(/status=offline/);
    await page.getByRole("button", { name: "Filters wissen" }).click();
    await expect(page).not.toHaveURL(/status=/);

    // Indeling wisselen: alle knooppunten blijven, de keuze staat in de URL. Boven 200 knooppunten tekent de kaart
    // alleen wat in beeld is; het tekstoverzicht telt altijd alle knooppunten.
    const textSummary = page.getByText(/Afhankelijkheden als tekst/);
    const all = (await textSummary.textContent())!.trim();
    for (const [label, key] of [["Krachtgestuurd", "kracht"], ["Cirkel", "cirkel"], ["Hiërarchisch", "hierarchisch"]] as const) {
      await page.getByLabel("Indeling").selectOption({ label });
      await expect(page).toHaveURL(new RegExp(`indeling=${key}`));
      await expect(textSummary).toHaveText(all);
      if (total <= 200) await expect(nodes).toHaveCount(total);
      else await expect(nodes.first()).toBeVisible();
    }

    // Zoeken op naam (met vertraging) en het detailpaneel.
    const name = (await nodes.first().locator("b").textContent())!.trim();
    await page.getByPlaceholder("Zoek naam, hostname, IP, locatie").fill(name);
    await expect(page).toHaveURL(/q=/);
    await expect(nodes.filter({ hasText: name }).first()).toBeVisible();
    await nodes.filter({ hasText: name }).first().click();
    const panel = page.getByRole("region", { name: "Geselecteerd apparaat" });
    await expect(panel.getByRole("heading", { level: 2, name })).toBeVisible();
    for (const tab of ["Prestaties", "Afhankelijkheden", "Alerts", "Gebeurtenissen", "Metadata", "Overzicht"]) {
      await panel.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
      await expect(panel.getByRole("tab", { name: new RegExp(`^${tab}`) })).toHaveAttribute("aria-selected", "true");
    }
    await expect(panel.getByRole("link", { name: "Apparaat openen" })).toHaveAttribute("href", /\/infrastructure\/environment\//);
    // Pijltjestoetsen tussen de tabbladen.
    await panel.getByRole("tab", { name: /^Overzicht/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(panel.getByRole("tab", { name: /^Prestaties/ })).toHaveAttribute("aria-selected", "true");

    // Contextmenu: rechtsklik, Escape sluit; "Alleen buren tonen" beperkt de kaart.
    await page.getByPlaceholder("Zoek naam, hostname, IP, locatie").fill("");
    await expect(nodes).toHaveCount(total);
    await nodes.filter({ hasText: name }).first().click({ button: "right" });
    const menu = page.getByRole("menu", { name: "Acties voor knooppunt" });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await nodes.filter({ hasText: name }).first().click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Alleen buren tonen" }).click();
    await expect(page.getByText(/Alleen \d+ knooppunt(en)? getoond\./)).toBeVisible();
    expect(await nodes.count()).toBeLessThanOrEqual(total);
    await page.getByRole("button", { name: "Alles tonen" }).click();
    await expect(nodes).toHaveCount(total);

    // Een soort verbergen via de legenda en weer tonen.
    const chip = page.getByRole("group", { name: "Soorten knooppunten tonen of verbergen" }).getByRole("button").first();
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await expect(page).toHaveURL(/verberg=/);
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");

    // Afhankelijkheden en problemen: kaartweergaven met hun eigen uitleg.
    await views(page).getByRole("tab", { name: "Afhankelijkheden" }).click();
    await expect(page).toHaveURL(/weergave=afhankelijkheden/);
    await expect(page.getByText(/stroomopwaarts \(waar het van afhangt\)/)).toBeVisible();
    await views(page).getByRole("tab", { name: "Problemen en impact" }).click();
    await expect(page.getByRole("heading", { name: /Problemen en mogelijke impact/ })).toBeVisible();
    await views(page).getByRole("tab", { name: "Cloud en containers" }).click();
    await expect(page.getByText(/Er is geen cloud- of Kubernetes-API gekoppeld/)).toBeVisible();

    // Metingen: grafieken, meetperiode in de URL, geen bron voor fouten en verzoeken.
    await views(page).getByRole("tab", { name: "Metingen" }).click();
    await expect(page).toHaveURL(/weergave=metingen/);
    await expect(page.getByRole("heading", { name: "CPU-gebruik" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Netwerklatentie" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Foutpercentage" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Tijdlijn van de systeemstatus/ })).toBeVisible();
    await page.getByText("Meer filters en periode").click();
    await page.getByRole("group", { name: "Meetperiode" }).getByRole("button", { name: "7 dagen" }).click();
    await expect(page).toHaveURL(/periode=7d/);
    await expect(page.getByRole("group", { name: "Meetperiode" }).getByRole("button", { name: "7 dagen" })).toHaveAttribute("aria-pressed", "true");

    // Verkeer: Sankey of een uitleg waarom er geen stromen zijn.
    await views(page).getByRole("tab", { name: "Verkeer" }).click();
    await expect(page.getByRole("heading", { name: /Verkeersstromen tussen apparaten/ })).toBeVisible();

    // Een gedeelde link opent dezelfde keuzes.
    await page.goto("/topology?weergave=netwerk&indeling=raster&periode=6h");
    await expect(views(page).getByRole("tab", { name: "Netwerk" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByLabel("Indeling")).toHaveValue("raster");

    // Toegankelijkheid in de metingen-weergave.
    await page.goto("/topology?weergave=metingen");
    await expect(page.getByRole("heading", { name: "CPU-gebruik" })).toBeVisible();
    // Tijdens laden zijn de grafieken bewust gedimd (ADR 0022); controleer het contrast als alles binnen is.
    await expect(page.locator("main .is-loading")).toHaveCount(0, { timeout: 30_000 });
    const axe = await new AxeBuilder({ page }).include("main").analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);

    expect(errors).toEqual([]);
  });

  test("API weigert ongeldige verzoeken en geeft geen gegevens zonder login", async ({ page, request }) => {
    const anonymous = await request.get("/api/topology?soort=laatste", { maxRedirects: 0 });
    expect([302, 303, 307, 401]).toContain(anonymous.status());
    await loginInDemo(page);
    const bad = await page.request.get("/api/topology?soort=reeks&metrics=geheim");
    expect(bad.status()).toBe(400);
    const foreign = await page.request.get("/api/topology?soort=apparaat&id=00000000-0000-4000-8000-000000000000");
    expect(foreign.status()).toBe(404);
    const summary = await page.request.get("/api/topology?soort=samenvatting&periode=1h");
    expect(summary.status()).toBe(200);
    expect(summary.headers()["cache-control"]).toContain("no-store");
    // Elke periode werkt, ook 30 dagen: daar valt de vorige periode buiten de bewaartermijn en is er geen vergelijking.
    for (const periode of ["15m", "24h", "7d", "30d"]) {
      const response = await page.request.get(`/api/topology?soort=samenvatting&periode=${periode}`);
      expect(response.status(), `samenvatting ${periode}`).toBe(200);
      if (periode === "30d") expect((await response.json()).throughput.previous).toBeNull();
    }
    for (const query of ["soort=laatste", "soort=beschikbaarheid", "soort=tijdlijn&periode=30d", "soort=statistiek&metrics=cpu_percent,latency_ms&perApparaat=1&periode=30d", "soort=reeks&metrics=cpu_percent,memory_percent&periode=30d"]) {
      expect((await page.request.get(`/api/topology?${query}`)).status(), query).toBe(200);
    }
  });

  test("past op een telefoonscherm zonder horizontaal scrollen", async ({ page }) => {
    await loginInDemo(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/topology");
    await expect(page.locator(".react-flow__node.nx").first()).toBeVisible();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    for (const weergave of ["metingen", "verkeer"]) {
      await page.goto(`/topology?weergave=${weergave}`);
      await expect(page.locator("main .is-loading")).toHaveCount(0, { timeout: 30_000 });
      expect(await overflow(), weergave).toBeLessThanOrEqual(1);
    }
  });
});
