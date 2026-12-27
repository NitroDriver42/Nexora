import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createTestUser, hasSupabaseEnv, MISSING_ENV } from "./users";

/**
 * Demo-omgeving 2.0 (ADR 0027): de simulatiepagina in productie (alleen uitleg) en in de demo (bediening,
 * scenario's, tempo, terugzetten). De database weigert simulatiefuncties voor productie, ook bij een directe aanroep.
 */

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await page.waitForURL(/\/dashboard/);
}

const running = (page: Page) => page.getByRole("region", { name: /Lopende en geplande scenario's/ });

test.describe("demo-simulatie", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(420_000);

  test("productie toont uitleg, de demo bedient de simulatie", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });

    const email = `simulatie-${Date.now()}@example.test`;
    const password = "Simulatie-wachtwoord-1";
    const supabase = await createTestUser(email, password);
    const org = await supabase.rpc("create_organization", { p_name: "Simulatie BV" });
    if (org.error) throw org.error;
    const prod = org.data as string;
    const sandbox = await supabase.rpc("create_demo_organization", { p_org: prod });
    if (sandbox.error) throw sandbox.error;

    // De scheiding zit in de database: een directe aanroep voor de productie-organisatie wordt geweigerd.
    for (const call of [
      supabase.rpc("demo_control", { p_org: prod, p_action: "pause" }),
      supabase.rpc("demo_reset", { p_org: prod, p_scope: "all" }),
      supabase.rpc("demo_tick", { p_org: prod }),
    ]) {
      const result = await call;
      expect(result.error?.message).toContain("demo-omgeving");
    }

    // Zolang pg_cron de historie aanvult (de eerste minuut of twee) houdt app.demo_backfill de simulatie vast en
    // weigert de database bediening met "probeer het over een minuut opnieuw". Eerst wachten tot dat klaar is.
    await expect.poll(async () => {
      const { data, error } = await supabase.from("demo_simulations").select("history_complete").eq("org_id", sandbox.data as string).single();
      if (error) throw error;
      return data.history_complete;
    }, { message: "de historie van de demo is aangevuld", timeout: 180_000, intervals: [2_000] }).toBe(true);

    await login(page, email, password);
    await page.goto("/simulation");
    await expect(page.getByText("In productie komen alle gegevens van echte bronnen")).toBeVisible();
    await expect(page.getByRole("button", { name: "Scenario starten" })).toHaveCount(0);

    await page.getByRole("button", { name: "Demo", exact: true }).click();
    await page.waitForURL(/gewisseld=demo/, { timeout: 30_000 });
    // De DEMO-markering bovenaan leidt naar de simulatie.
    await page.locator("a.env-sim").click();
    await page.waitForURL(/\/simulation/);
    await expect(page.getByRole("heading", { level: 1, name: "Simulatie" })).toBeVisible();
    await expect(page.locator(".facts")).toContainText("Loopt");
    // Het verhaal bij het openen: SRV-APP-02 onder hoge CPU-belasting.
    await expect(running(page)).toContainText("Hoge CPU-belasting");
    await expect(running(page).getByRole("link", { name: "SRV-APP-02" })).toBeVisible();
    await expect(page.getByRole("region", { name: /Gesimuleerde infrastructuur/ })).toContainText("Cloudregio Frankfurt");

    // Een scenario starten: de doellijst toont alleen apparaten waarop het werkt.
    await page.getByLabel("Scenario", { exact: true }).selectOption({ label: "Tragere database" });
    const target = page.getByLabel("Doel");
    await expect(target.locator("option", { hasText: "FRA-GW-001" })).toHaveCount(0);
    await page.getByLabel("Scenario", { exact: true }).selectOption({ label: "Verkeerspiek" });
    await target.selectOption({ label: "FRA-GW-001" });
    await page.getByRole("radio", { name: "Hoog" }).check();
    await page.getByLabel("Duur (minuten)").fill("20");
    await page.getByRole("button", { name: "Scenario starten" }).click();
    const spike = running(page).getByRole("row").filter({ hasText: "Verkeerspiek" });
    await expect(spike).toBeVisible({ timeout: 30_000 });
    await expect(spike).toContainText("FRA-GW-001");

    // Tempo en pauzeren.
    await page.getByRole("group", { name: "Tempo" }).getByRole("button", { name: "Snel" }).click();
    await expect(page.getByRole("group", { name: "Tempo" }).getByRole("button", { name: "Snel" })).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
    await page.getByRole("button", { name: "Pauzeren" }).click();
    await expect(page.getByRole("button", { name: "Hervatten" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".facts")).toContainText("Gepauzeerd");
    await page.getByRole("button", { name: "Hervatten" }).click();
    await expect(page.getByRole("button", { name: "Pauzeren" })).toBeVisible({ timeout: 30_000 });

    // Stoppen met geleidelijk herstel: het scenario bouwt af en blijft zichtbaar tot het klaar is.
    await spike.getByRole("button", { name: "Stoppen" }).click();
    await expect(spike).toContainText("Herstelt", { timeout: 30_000 });
    await expect(spike.getByRole("button", { name: "Stoppen" })).toHaveCount(0);
    // Terugdraaien (na bevestiging) zet alles meteen terug: het scenario verhuist naar de afgelopen scenario's.
    page.once("dialog", (dialog) => dialog.accept());
    await spike.getByRole("button", { name: "Terugdraaien" }).click();
    await expect(running(page).getByRole("row").filter({ hasText: "Verkeerspiek" })).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByRole("region", { name: /Afgelopen scenario's/ })).toContainText("Verkeerspiek");

    // Terugzetten vraagt een bevestiging.
    const alerts = page.locator("form.sim-reset").filter({ hasText: "Alle alerts" });
    await alerts.getByRole("checkbox", { name: "Ja, terugzetten" }).check();
    // Gelukt: de pagina laadt opnieuw. Niet op "load" wachten: dat kan nog dat van de vorige actie zijn. Het merkteken
    // verdwijnt pas met de nieuwe pagina.
    await page.evaluate(() => { document.documentElement.dataset.voorHerladen = "1"; });
    await alerts.getByRole("button", { name: "Terugzetten" }).click();
    await page.waitForFunction(() => !document.documentElement.dataset.voorHerladen && document.readyState === "complete", undefined, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Simulatie" })).toBeVisible();
    await expect(page.locator("form.sim-reset [role=alert]")).toHaveCount(0);

    const clean = async () => {
      const axe = await new AxeBuilder({ page }).include("main").analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    };
    await clean();

    // De voorspelling "opslag loopt vol": in de demo groeien vier systemen, er zijn er altijd een paar bijna vol.
    await page.goto("/infrastructure/monitoring");
    const storage = page.getByRole("region", { name: /Opslag loopt vol/ });
    const growing = storage.locator("tbody tr").filter({ hasText: /EHV-SRV-003|RDC-DB-002|FRA-DB-001|RDC-STO-002/ });
    await expect(growing.first()).toContainText(/ongeveer \d+ dag/);
    expect(await growing.count()).toBeGreaterThanOrEqual(2);
    await clean();
    await growing.first().getByRole("link").click();
    await expect(page.getByText(/Opslag vol over ongeveer \d+ dag/)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
