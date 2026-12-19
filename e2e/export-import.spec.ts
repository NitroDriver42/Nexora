import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createTestUser, hasSupabaseEnv, MISSING_ENV } from "./users";

/**
 * CSV-export en -import (ADR 0029): de export volgt de filters van de lijst, de import toont eerst een voorbeeld en
 * slaat pas op na bevestigen. Een viewer ziet de exportknop, maar niet de import, en krijgt de auditlog niet.
 */

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mailadres").fill(email);
  await page.getByLabel("Wachtwoord").fill(password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await page.waitForURL(/\/dashboard/);
}

test.describe("CSV-export en -import", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(180_000);

  test("exporteren met filters, importeren met voorbeeld", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    const email = `csv-${Date.now()}@example.test`;
    const password = "Csv-wachtwoord-1";
    const supabase = await createTestUser(email, password);
    const org = await supabase.rpc("create_organization", { p_name: "Csv BV" });
    if (org.error) throw org.error;
    const orgId = org.data as string;
    const seeded = await supabase.from("components").insert([
      { org_id: orgId, name: "CSV-SRV-01", type: "server", owner_name: "Jan", description: "=HYPERLINK(\"http://x\")" },
      { org_id: orgId, name: "CSV-SW-01", type: "switch", owner_name: "Jan" },
    ]);
    if (seeded.error) throw seeded.error;

    await login(page, email, password);

    // Export met filter: alleen servers, Nederlands met puntkomma, formule onschadelijk gemaakt.
    const exported = await page.request.get("/api/export/inventaris?type=server");
    expect(exported.status()).toBe(200);
    expect(exported.headers()["content-type"]).toContain("text/csv");
    expect(exported.headers()["content-disposition"]).toMatch(/attachment; filename="nexora-inventaris-\d{4}-\d{2}-\d{2}\.csv"/);
    const csv = await exported.text();
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain("Naam;Type;IP-adres");
    expect(csv).toContain("CSV-SRV-01;Server;");
    expect(csv).not.toContain("CSV-SW-01");
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);

    // De knop op de pagina neemt de filters mee.
    await page.goto("/infrastructure/environment?type=server");
    await expect(page.getByRole("link", { name: "Exporteren (CSV)" })).toHaveAttribute("href", "/api/export/inventaris?type=server");
    for (const kind of ["alerts", "risicos", "auditlog", "inventaris-sjabloon"]) {
      expect((await page.request.get(`/api/export/${kind}`)).status(), kind).toBe(200);
    }
    expect((await page.request.get("/api/export/onbekend")).status()).toBe(404);

    // Import: voorbeeld eerst, niets opgeslagen tot bevestigen.
    await page.getByRole("link", { name: "Importeren (CSV)" }).click();
    await page.waitForURL(/\/infrastructure\/environment\/import/);
    const file = (text: string) => ({ name: "apparaten.csv", mimeType: "text/csv", buffer: Buffer.from(text, "utf8") });
    await page.getByLabel("CSV-bestand (hoogstens 1000 rijen)").setInputFiles(file("Naam;Type;Eigenaar;IP-adres\nCSV-SRV-01;;Piet;\nCSV-FW-01;Firewall;;10.9.9.9\nCSV-KAPOT;broodrooster;;"));
    const preview = page.getByRole("region", { name: "2. Controleren" });
    await expect(preview).toContainText("Onbekend type: broodrooster.");
    await expect(page.getByRole("button", { name: "Importeren", exact: true })).toBeDisabled();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.map((violation) => violation.id)).toEqual([]);

    await page.getByLabel("CSV-bestand (hoogstens 1000 rijen)").setInputFiles(file("Naam;Type;Eigenaar;IP-adres\nCSV-SRV-01;;Piet;\nCSV-FW-01;Firewall;;10.9.9.9"));
    await expect(preview.locator(".facts")).toContainText(/Nieuw\s*1/);
    await expect(preview.locator(".facts")).toContainText(/Bijwerken\s*1/);
    await expect(preview).toContainText("Eigenaar");
    const before = await supabase.from("components").select("name").eq("org_id", orgId);
    expect(before.data?.map((row) => row.name).sort()).toEqual(["CSV-SRV-01", "CSV-SW-01"]);

    await page.getByRole("button", { name: "Importeren", exact: true }).click();
    await expect(page.getByText("Klaar: 1 toegevoegd, 1 bijgewerkt.")).toBeVisible();
    const after = await supabase.from("components").select("name,owner_name,description,type,ip_address").eq("org_id", orgId).order("name");
    expect(after.data).toEqual([
      { name: "CSV-FW-01", owner_name: null, description: null, type: "firewall", ip_address: "10.9.9.9" },
      { name: "CSV-SRV-01", owner_name: "Piet", description: "=HYPERLINK(\"http://x\")", type: "server", ip_address: null },
      { name: "CSV-SW-01", owner_name: "Jan", description: null, type: "switch", ip_address: null },
    ]);

    // Engels: komma als scheidingsteken.
    // Bij inloggen zet de app het taalcookie uit het profiel; overschrijf precies dat cookie.
    const current = (await page.context().cookies()).find((cookie) => cookie.name === "nexora_locale");
    await page.context().addCookies([current ? { ...current, value: "en" } : { name: "nexora_locale", value: "en", url: page.url() }]);
    const english = await (await page.request.get("/api/export/inventaris")).text();
    expect(english).toContain("Name,Type,IP address");
    expect(errors).toEqual([]);
  });

  test("viewer: export wel, import en auditlog niet", async ({ page }) => {
    const stamp = Date.now();
    const admin = await createTestUser(`csv-admin-${stamp}@example.test`, "Csv-wachtwoord-1");
    const org = await admin.rpc("create_organization", { p_name: "Csv Viewer BV" });
    if (org.error) throw org.error;
    const viewerEmail = `csv-viewer-${stamp}@example.test`;
    await createTestUser(viewerEmail, "Csv-wachtwoord-1");
    const added = await admin.rpc("add_member_by_email", { p_org: org.data as string, p_email: viewerEmail, p_role: "viewer" });
    if (added.error) throw added.error;

    await login(page, viewerEmail, "Csv-wachtwoord-1");
    await page.goto("/infrastructure/environment");
    await expect(page.getByRole("link", { name: "Exporteren (CSV)" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Importeren (CSV)" })).toHaveCount(0);
    expect((await page.request.get("/api/export/inventaris")).status()).toBe(200);
    expect((await page.request.get("/api/export/auditlog")).status()).toBe(403);
    expect((await page.request.get("/api/export/inventaris-sjabloon")).status()).toBe(403);
    await page.goto("/infrastructure/environment/import");
    await expect(page.getByText("Alleen beheerders en engineers kunnen apparaten importeren.")).toBeVisible();

    await page.context().clearCookies();
    expect((await page.request.get("/api/export/inventaris")).status()).toBe(401);
  });
});
