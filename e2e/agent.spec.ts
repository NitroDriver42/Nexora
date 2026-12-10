import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";

/**
 * Fase 7a (master prompt §8.1-8.5): een nagebootste agent doorloopt dezelfde stappen als de Windows-agent:
 * aansluiten, heartbeat met hardware, status, alert en afmelden. De nabootsing staat alleen hier, niet in de exe.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

test.describe("Windows-agent", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(300_000);

  test("aansluiten, inventaris, status, alert, dubbel apparaat en afmelden", async ({ page, request }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `agent-${Date.now()}@example.test`;
    const password = "Agent-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Agent BV" });
    if (org.error) throw org.error;
    const devices = await supabase.from("components").insert([
      { org_id: org.data as string, name: "E2E-AGENT-01", type: "server" },
      { org_id: org.data as string, name: "E2E-DUBBEL", type: "server", mac_address: "3C:52:82:AA:BB:CC" },
    ]).select("id,name");
    if (devices.error) throw devices.error;
    const deviceId = devices.data.find((d) => d.name === "E2E-AGENT-01")!.id as string;
    const rule = await supabase.from("alert_rules").update({ duration_minutes: 0 }).eq("org_id", org.data as string).eq("rule_type", "cpu_high").select("id");
    if (rule.error) throw rule.error;
    expect(rule.data.length).toBeGreaterThan(0);

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // De methode hangt af van het soort apparaat; voor een switch is er geen agent.
    await page.goto("/infrastructure/discovery");
    const connect = page.getByRole("region", { name: "Apparaat aansluiten" });
    await expect(connect.getByText("Windows-agent", { exact: true })).toBeVisible();
    await expect(connect.getByLabel("Installatieopdracht")).toContainText("nexora-agent.exe install --server http");
    await connect.getByRole("link", { name: "Netwerkswitch" }).click();
    await expect(connect.getByText("Collector in het netwerk")).toBeVisible();
    await expect(connect.getByText("Windows-agent", { exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Hardwarecategorie")).toHaveValue("network_switch");

    // Vanaf het apparaat naar een token; het apparaat is al gekozen.
    await page.goto(`/integrations?apparaat=${deviceId}`);
    await expect(page.getByRole("combobox", { name: "Apparaat", exact: true })).toHaveValue(deviceId);
    await page.getByRole("button", { name: "Enrollment-token maken" }).click();
    const token = await page.getByRole("textbox", { name: "Enrollment-token (eenmalig)" }).inputValue();
    await expect(page.getByLabel("Installatieopdracht")).not.toContainText(token);

    const enroll = await request.post("/api/v1/enroll", { data: { token, agent_version: "1.0.0" } });
    expect(enroll.status()).toBe(201);
    const { credential } = await enroll.json();
    const headers = { Authorization: `Bearer ${credential}` };
    const at = new Date().toISOString();
    const sent = await request.post("/api/v1/ingest", { headers, data: {
      schema: "1", agent: { version: "1.0.0" }, sequence: Date.now(), sent_at: at, heartbeat: { interval_s: 60, uptime_s: 5000 },
      metrics: [{ name: "cpu_percent", value: 99, unit: "%", at }, { name: "memory_percent", value: 40, unit: "%", at }],
      inventory: {
        os: { name: "Microsoft Windows Server 2022 Standard", version: "10.0.20348" },
        software: [{ name: "E2E Software", version: "1.2", vendor: "Test" }],
        hardware: {
          category: "server", system: { hostname: "E2E-AGENT-01", manufacturer: "Testfabrikant", model: "T-100", serialNumber: "E2E-SERIE-1" },
          processor: { model: "Test CPU", physicalCores: 8 }, memory: { totalBytes: 17179869184 },
          storage: [], volumes: [], network: [{ name: "Ethernet", macAddress: "3C:52:82:AA:BB:CC", ipAddresses: ["10.0.0.5"] }], gpu: [], warnings: [],
        },
      },
    } });
    expect(sent.status(), await sent.text()).toBe(202);
    expect(await sent.json()).toMatchObject({ accepted_metrics: 2, rejected_metrics: 0 });

    // Status, versie en het signaal over het dubbele MAC-adres.
    await page.goto("/infrastructure/discovery");
    const row = page.getByRole("region", { name: /Aangesloten apparaten/ }).getByRole("row", { name: /E2E-AGENT-01/ });
    await expect(row).toContainText("Online");
    await expect(row).toContainText("1.0.0");
    const signals = page.getByRole("region", { name: /Mogelijk dubbel/ });
    await expect(signals.getByRole("row", { name: /Zelfde MAC-adres/ })).toContainText("E2E-DUBBEL");
    for (const mode of ["light", "dark"] as const) {
      await page.context().addCookies([{ name: "nexora_theme", value: mode, url: new URL(page.url()).origin }]);
      for (const route of ["/infrastructure/discovery", "/integrations"]) {
        await page.goto(route);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByRole("region", { name: /Aangesloten apparaten/ })).toBeVisible();
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations.map((v) => `${mode} ${route}: ${v.id} (${v.nodes.length}×)`)).toEqual([]);
      }
    }

    // De hardwarepagina toont wat het apparaat meldde, met de herkomst.
    await page.goto(`/infrastructure/environment/${deviceId}/hardware`);
    await expect(page.getByText("Bron: Agent")).toBeVisible();
    await expect(page.getByText("E2E-SERIE-1")).toBeVisible();
    await expect(page.getByRole("link", { name: "E2E Software" })).toBeVisible();

    // De CPU-regel opent een alert bij de volgende evaluatie (elke minuut).
    await expect.poll(async () => {
      await page.goto("/alerts");
      return page.getByRole("row", { name: /E2E-AGENT-01/ }).count();
    }, { timeout: 150_000, intervals: [5_000] }).toBeGreaterThan(0);

    // Afmelden: de sleutel werkt direct niet meer, de gegevens blijven.
    expect((await request.post("/api/v1/unenroll")).status()).toBe(401);
    expect((await request.post("/api/v1/unenroll", { headers })).status()).toBe(200);
    expect((await request.post("/api/v1/unenroll", { headers })).status()).toBe(401);
    expect((await request.post("/api/v1/ingest", { headers, data: { schema: "1", sequence: Date.now() } })).status()).toBe(401);
    await page.goto("/integrations");
    await expect(page.getByRole("row", { name: /E2E-AGENT-01/ })).toContainText("Afgemeld door het apparaat");
    await page.goto(`/infrastructure/environment/${deviceId}/hardware`);
    await expect(page.getByText("E2E-SERIE-1")).toBeVisible();
    await expect(page.getByText("heeft geen eigen sleutel")).toBeVisible();
  });
});
