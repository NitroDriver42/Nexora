import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Fase 8a (ADR 0017): een ingevuld apparaat is niet 'online', een nieuwe alert verschijnt zonder verversen,
 * globaal zoeken werkt met het toetsenbord, en de geschiedenis is te filteren en door te bladeren.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function expectAccessible(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    // Zonder overgangen: anders meet axe knoppen halverwege de kleurwissel.
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${name} ${mode}: ${v.id} (${v.nodes.length}×) ${v.nodes[0]?.target}`)).toEqual([]);
  }
}

test.describe("status, live, zoeken en geschiedenis", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(420_000);

  test("van ingevuld apparaat tot alert zonder verversen", async ({ page, request }) => {
    expect((await request.get("/api/live")).status()).toBe(401);
    expect((await request.get("/api/search?q=test")).status()).toBe(401);

    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `live-${Date.now()}@example.test`, password = "Live-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Live BV" });
    if (org.error) throw org.error;
    const orgId = org.data as string;
    const devices = await supabase.from("components").insert(
      Array.from({ length: 60 }, (_, i) => ({ org_id: orgId, name: `LIVE-${String(i + 1).padStart(2, "0")}`, type: "server" as const, ip_address: `10.250.80.${i + 1}`, mac_address: `02:8A:00:00:00:${(i + 1).toString(16).padStart(2, "0")}` })),
    ).select("id,name");
    if (devices.error) throw devices.error;

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // Status: niets is gemeten, dus niets is online.
    await expect(page.locator(".summary")).toContainText("60 apparaten worden niet gemeten.");
    await expect(page.getByRole("link", { name: /^Gemeten/ })).toContainText("60 niet gemeten");
    await expect(page.getByRole("link", { name: /^Online/ })).toHaveText(/^Online\s*0$/);
    await page.goto("/infrastructure/environment?status=active");
    await expect(page.getByText("0 van 60 apparaten")).toBeVisible();
    await page.goto("/infrastructure/environment?status=unmeasured&q=LIVE-07");
    await expect(page.getByRole("row", { name: /LIVE-07/ })).toContainText("Niet gemeten");

    // Zoeken met het toetsenbord: MAC in een andere schrijfwijze, pijltjes, Enter.
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Zoeken in NEXORA" });
    await expect(dialog.getByRole("option", { name: "Apparaat registreren" })).toBeVisible();
    await dialog.getByRole("combobox").fill("028a.0000.0007");
    await expect(dialog.getByRole("option", { name: /LIVE-07/ })).toContainText("MAC");
    await dialog.getByRole("combobox").fill("live-0");
    await expect(dialog.getByRole("option")).toHaveCount(9);
    await page.keyboard.press("ArrowDown");
    await expect(dialog.getByRole("option", { selected: true })).toContainText("LIVE-02");
    await expectAccessible(page, "zoeken");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Zoeken Ctrl K" }).click();
    await dialog.getByRole("combobox").fill("10.250.80.12");
    await expect(dialog.getByRole("option", { name: /LIVE-12/ })).toBeVisible();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/infrastructure\/environment\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "LIVE-12" })).toBeVisible();
    await expect(page.getByText("Nooit gemeten")).toBeVisible();

    // Met de hand: wel onderhoud, niet offline. Het formulier staat achter "Gegevens bewerken" (ADR 0018).
    await page.getByText("Gegevens bewerken").click();
    const usage = page.getByLabel(/^Gebruik/);
    await expect(usage.locator("option")).toHaveText(["In gebruik", "Onderhoud", "Buiten gebruik"]);
    await usage.selectOption({ label: "Onderhoud" });
    await page.getByRole("button", { name: "Gegevens opslaan" }).click();
    await expect(page.getByRole("heading", { name: "LIVE-12" }).locator("..")).toContainText("Onderhoud");

    // Geschiedenis: oud en nieuw, filter op apparaat, en bladeren zonder herhaling.
    const id = devices.data.find((d) => d.name === "LIVE-12")!.id;
    await page.goto(`/infrastructure/history?soort=change&apparaat=${id}`);
    const change = page.getByRole("listitem").filter({ hasText: "Apparaat gewijzigd" });
    await expect(change).toContainText("In gebruik");
    await expect(change).toContainText("Onderhoud");
    await page.goto("/infrastructure/history?soort=change");
    const times = page.locator(".history > li");
    await expect(times).toHaveCount(50);
    const first = await times.allTextContents();
    await page.getByRole("link", { name: "Ouder" }).click();
    await page.waitForURL(/voor=/);
    await expect(times).toHaveCount(11);
    const second = await times.allTextContents();
    expect(new Set([...first, ...second]).size).toBe(61);
    await page.getByRole("link", { name: "Naar het nieuwste" }).click();
    await expect(times).toHaveCount(50);
    await expectAccessible(page, "geschiedenis");

    // Live: de alert komt binnen op een open scherm, terwijl ingevulde tekst blijft staan.
    await page.goto("/infrastructure/environment");
    const alertsLink = page.getByRole("navigation", { name: "Hoofdnavigatie" }).getByRole("link", { name: /^Alerts/ });
    await expect(alertsLink).toHaveText("Alerts");
    const filter = page.getByRole("textbox", { name: "Zoeken" });
    await filter.fill("half getypt");
    const loads: string[] = [];
    page.on("load", () => loads.push(page.url()));
    const expires = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const update = await supabase.from("components").update({ cert_expires_on: expires }).eq("org_id", orgId).in("name", ["LIVE-12", "LIVE-13"]);
    if (update.error) throw update.error;
    // LIVE-12 is in onderhoud: die alert is onderdrukt en telt niet mee.
    await expect(alertsLink).toHaveText("Alerts1 actief", { timeout: 150_000 });
    await expect(filter).toHaveValue("half getypt");
    expect(loads).toEqual([]);
  });
});
