import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Fase 6b (master prompt §9.2-9.4): een regel opent een alert (via pg_cron), iemand bevestigt en snoozet,
 * onderhoud onderdrukt de alert, regels en voorkeuren zijn instelbaar, en de demo verstuurt niets.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** "YYYY-MM-DDTHH:MM" in Nederlandse tijd, zoals een datetime-local-veld het verwacht. */
const amsterdam = (at: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
  .format(at).replace(" ", "T");

/** De evaluatie draait elke minuut; ververs tot de verwachte tekst er staat. */
async function waitForRow(page: Page, path: string, name: RegExp) {
  await expect.poll(async () => {
    await page.goto(path);
    return page.getByRole("row", { name }).count();
  }, { timeout: 150_000, intervals: [5_000] }).toBeGreaterThan(0);
}

test.describe("alerts, onderhoud en meldingen", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(420_000);

  test("levenscyclus van een alert", async ({ page }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `alerts-${Date.now()}@example.test`;
    const password = "Alerts-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Alerts BV" });
    if (org.error) throw org.error;
    const expires = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const device = await supabase.from("components").insert({ org_id: org.data as string, name: "E2E-CERT-01", type: "server", cert_expires_on: expires }).select("id").single();
    if (device.error) throw device.error;

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // De standaardregel 'Certificaat verloopt' opent een alert bij de volgende evaluatie.
    await waitForRow(page, "/alerts", /E2E-CERT-01/);
    const row = page.getByRole("row", { name: /E2E-CERT-01/ });
    await expect(row).toContainText("Certificaat verloopt binnenkort");
    await expect(row).toContainText("over 5 dagen");
    await row.getByRole("link", { name: "Certificaat verloopt binnenkort" }).click();

    // Bevestigen met notitie, dan snoozen; beide staan in de geschiedenis met wie het deed.
    await page.getByLabel("Bevestigen, met een notitie (optioneel)").fill("Vernieuwing aangevraagd");
    await page.getByRole("button", { name: "Bevestigen" }).click();
    await expect(page.getByRole("heading", { name: "Toestand: Bevestigd" })).toBeVisible();
    const history = page.getByRole("region", { name: /Geschiedenis/ });
    await expect(history).toContainText("Vernieuwing aangevraagd");
    await expect(history).toContainText("Geopend door NEXORA");
    await page.getByLabel("Snoozen: geen melding gedurende").selectOption({ label: "4 uur" });
    await page.getByRole("button", { name: "Opslaan" }).click();
    await expect(page.getByRole("heading", { name: "Toestand: Gesnoozed" })).toBeVisible();

    // Onderhoud plannen voor het apparaat: de alert wordt onderdrukt.
    await page.goto("/alerts/maintenance");
    await page.getByText("Onderhoud plannen").first().click();
    await page.getByLabel("Naam", { exact: true }).fill("Certificaat vervangen");
    await page.getByLabel("Voor", { exact: true }).selectOption({ label: "E2E-CERT-01" });
    await page.getByLabel("Begin", { exact: true }).fill(amsterdam(new Date(Date.now() - 3_600_000)));
    await page.getByLabel("Einde", { exact: true }).fill(amsterdam(new Date(Date.now() + 7_200_000)));
    await page.getByRole("button", { name: "Onderhoud plannen" }).click();
    await expect(page.getByRole("row", { name: /Certificaat vervangen/ })).toContainText("Actief tot");
    await waitForRow(page, "/alerts?status=onderdrukt", /E2E-CERT-01/);
    await expect(page.getByRole("row", { name: /E2E-CERT-01/ })).toContainText("in onderhoud");

    // Een regel aanpassen (alleen beheerders).
    await page.goto("/alerts/rules");
    const disk = page.getByRole("row", { name: /Schijf bijna vol/ });
    await disk.getByText("Wijzigen").click();
    await disk.getByLabel("Drempel (%)").fill("95");
    await disk.getByRole("button", { name: "Opslaan" }).click();
    await expect(page.getByRole("row", { name: /Schijf bijna vol/ })).toContainText("95 %");
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);

    // Een regel verwijderen vanuit de tabel, na bevestiging.
    page.once("dialog", (dialog) => dialog.accept());
    const os = page.getByRole("row", { name: /Verouderd besturingssysteem/ });
    await os.getByText("Wijzigen").click();
    await os.getByRole("button", { name: "Regel verwijderen" }).click();
    await expect(page.getByRole("row", { name: /Verouderd besturingssysteem/ })).toHaveCount(0);

    // Eigen meldingsvoorkeur.
    await page.goto("/settings");
    await page.getByLabel("Vanaf ernst").selectOption({ label: "Waarschuwing en kritiek" });
    await page.getByLabel("Stille uren").check();
    // Na opslaan laadt de pagina zelf opnieuw (components/ActionForm.tsx).
    await Promise.all([
      page.waitForEvent("load"),
      page.getByRole("form", { name: "Mijn meldingen" }).getByRole("button", { name: "Opslaan" }).click(),
    ]);
    await expect(page.getByLabel("Vanaf ernst")).toHaveValue("warning");
    await expect(page.getByLabel("Stille uren")).toBeChecked();

    // Demo: alerts uit de demodata, maar nooit een rij in de outbox.
    await page.getByRole("button", { name: "Demo", exact: true }).click();
    await page.waitForURL(/gewisseld=demo/, { timeout: 30_000 });
    await page.goto("/alerts");
    await expect(page.getByText("Er worden nooit meldingen verstuurd vanuit de demo")).toBeVisible();
    const demo = await supabase.from("organizations").select("id").eq("kind", "demo").single();
    if (demo.error) throw demo.error;
    await expect.poll(async () => (await supabase.from("alerts").select("id", { count: "exact", head: true }).eq("org_id", demo.data.id)).count ?? 0,
      { timeout: 150_000, intervals: [5_000] }).toBeGreaterThan(0);
    const outbox = await supabase.from("notification_outbox").select("id", { count: "exact", head: true }).eq("org_id", demo.data.id);
    expect(outbox.error).toBeNull();
    expect(outbox.count).toBe(0);
  });
});
