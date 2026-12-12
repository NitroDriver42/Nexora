import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/**
 * Fase 6a (master prompt §8.2, §8.6, §9.1): token maken in de app, apparaat aansluiten via de API,
 * gegevens sturen, status zien, en intrekken werkt direct.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

test.describe("apparaat aansluiten en ingest", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(180_000);

  test("enrollment, heartbeat, status en intrekken", async ({ page, request }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `ingest-${Date.now()}@example.test`;
    const password = "Ingest-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Ingest BV" });
    if (org.error) throw org.error;
    const device = await supabase.from("components").insert({ org_id: org.data as string, name: "E2E-SRV-01", type: "server", hostname: "e2e-srv-01" }).select("id").single();
    if (device.error) throw device.error;

    // Zonder of met een ongeldige aanvraag: duidelijke fouten, geen sessie nodig.
    expect((await request.post("/api/v1/ingest", { data: { schema: "1", sequence: 1 } })).status()).toBe(401);
    const wrongType = await request.post("/api/v1/ingest", { headers: { Authorization: `Bearer nxk_${"0".repeat(64)}`, "Content-Type": "text/plain" }, data: "x" });
    expect(wrongType.status()).toBe(415);
    const invalid = await request.post("/api/v1/ingest", { headers: { Authorization: `Bearer nxk_${"0".repeat(64)}` }, data: { schema: "1", sequence: -1 } });
    expect(invalid.status()).toBe(400);
    expect((await invalid.json()).details.join(" ")).toContain("sequence");

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // Token maken in de app; het geheim staat één keer op het scherm.
    await page.getByRole("link", { name: "Integraties" }).click();
    // Het dashboard heeft ook een keuzelijst "Apparaat"; wacht tot de nieuwe pagina er staat.
    await expect(page.getByRole("heading", { level: 1, name: "Integraties" })).toBeVisible();
    await page.getByRole("combobox", { name: "Apparaat", exact: true }).selectOption({ label: "E2E-SRV-01" });
    await page.getByRole("button", { name: "Enrollment-token maken" }).click();
    const tokenField = page.getByRole("textbox", { name: "Enrollment-token (eenmalig)" });
    await expect(tokenField).toHaveValue(/^nxe_[0-9a-f]{64}$/);
    const token = await tokenField.inputValue();

    const enroll = await request.post("/api/v1/enroll", { data: { token, agent_version: "0.1.0-e2e" } });
    expect(enroll.status()).toBe(201);
    const { credential } = await enroll.json();
    expect(credential).toMatch(/^nxd_[0-9a-f]{64}$/);
    expect((await request.post("/api/v1/enroll", { data: { token } })).status()).toBe(401);

    const auth = { Authorization: `Bearer ${credential}` };
    const payload = { schema: "1", sequence: 1, heartbeat: { interval_s: 60, uptime_s: 3600 }, metrics: [{ name: "cpu_percent", value: 37, unit: "%" }, { name: "geheim", value: 1 }] };
    const sent = await request.post("/api/v1/ingest", { headers: auth, data: payload });
    expect(sent.status()).toBe(202);
    expect(await sent.json()).toMatchObject({ accepted_metrics: 1, rejected_metrics: 1, matched_on: "device_credential", duplicate: false });
    expect(await (await request.post("/api/v1/ingest", { headers: auth, data: payload })).json()).toMatchObject({ duplicate: true });

    // De apparaatpagina toont de gemeten status.
    await page.goto(`/infrastructure/environment/${device.data.id}`);
    await expect(page.getByRole("heading", { name: "E2E-SRV-01" }).locator("..")).toContainText("Online");
    await expect(page.locator("p", { hasText: "Laatst gezien" })).toContainText("zojuist");

    // Na verversen staat het geheim nergens meer op de pagina.
    await page.goto("/integrations");
    expect(await page.content()).not.toContain(token);
    await expect(page.getByRole("row", { name: /E2E-SRV-01/ })).toContainText("0.1.0-e2e");

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("row", { name: /E2E-SRV-01/ }).getByRole("button", { name: "Intrekken" }).click();
    await expect(page.getByRole("row", { name: /E2E-SRV-01/ })).toContainText("Ingetrokken");
    expect((await request.post("/api/v1/ingest", { headers: auth, data: { ...payload, sequence: 2 } })).status()).toBe(401);

    // De demo neemt niets aan en maakt geen sleutels.
    await page.getByRole("button", { name: "Demo", exact: true }).click();
    await page.waitForURL(/gewisseld=demo/, { timeout: 30_000 });
    await page.goto("/integrations");
    await expect(page.getByText("In de demo-omgeving komen geen echte gegevens binnen")).toBeVisible();
  });
});
