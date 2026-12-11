import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";

/**
 * Fase 7b (master prompt §8.4): een beheerder wijst een collector aan en voegt een subnet toe; een nagebootste
 * collector meldt gevonden apparaten. Fase 7c: bevestigde apparaten worden gemeten en een gevonden verbinding wordt bevestigd. Er wordt in deze test geen enkel echt netwerk gescand.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

test.describe("Netwerkdetectie", () => {
  test.skip(!url || !anonKey, "Supabase-omgevingsvariabelen ontbreken");
  test.setTimeout(240_000);

  test("collector aanwijzen, scannen, koppelen, toevoegen en negeren", async ({ page, request }) => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const email = `scan-${Date.now()}@example.test`;
    const password = "Scan-wachtwoord-1";
    const signUp = await supabase.auth.signUp({ email, password });
    if (signUp.error) throw signUp.error;
    const org = await supabase.rpc("create_organization", { p_name: "Scan BV" });
    if (org.error) throw org.error;
    const orgId = org.data as string;
    const devices = await supabase.from("components").insert([
      { org_id: orgId, name: "E2E-COLLECTOR", type: "server" },
      { org_id: orgId, name: "E2E-SWITCH", type: "switch", mac_address: "3C:52:82:00:10:01" },
    ]).select("id,name");
    if (devices.error) throw devices.error;
    const collectorId = devices.data.find((d) => d.name === "E2E-COLLECTOR")!.id as string;
    const token = await supabase.rpc("create_enrollment_token", { p_org: orgId, p_component: collectorId, p_valid_minutes: 30 });
    if (token.error) throw token.error;
    const enroll = await request.post("/api/v1/enroll", { data: { token: (token.data as { token: string }).token, agent_version: "1.1.0" } });
    expect(enroll.status()).toBe(201);
    const headers = { Authorization: `Bearer ${(await enroll.json()).credential}` };
    const config = async () => (await request.post("/api/v1/collector/config", { headers, data: { agent_version: "1.1.0", subnets: ["10.250.77.0/24"], snmp_subnets: ["10.250.77.0/24"] } })).json();

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(email);
    await page.getByLabel("Wachtwoord").fill(password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // Zonder aanwijzing krijgt de computer niets te doen.
    expect(await config()).toMatchObject({ collector: false, scopes: [] });
    await page.goto("/infrastructure/network-scan");
    const collectors = page.getByRole("region", { name: "Collectors" });
    await collectors.getByLabel("Computer met de agent").selectOption(collectorId);
    await collectors.getByRole("button", { name: "Aanwijzen als collector" }).click();
    await expect(collectors.getByText("Wacht op de computer")).toBeVisible();

    // Een openbaar subnet wordt geweigerd; een privésubnet wordt genormaliseerd.
    const subnets = page.getByRole("region", { name: "Subnetten" });
    await subnets.getByText("Subnet toevoegen").first().click();
    await subnets.getByLabel("Naam").fill("Testnetwerk");
    await subnets.getByLabel("Subnet", { exact: true }).fill("8.8.8.0/24");
    await subnets.getByRole("button", { name: "Subnet toevoegen" }).click();
    await expect(subnets.getByRole("alert")).toContainText("Alleen privéadressen");
    await subnets.getByLabel("Subnet", { exact: true }).fill("10.250.77.9/24");
    await subnets.getByRole("button", { name: "Subnet toevoegen" }).click();
    const scope = subnets.getByRole("row", { name: /Testnetwerk 10\.250/ });
    await expect(scope).toContainText("10.250.77.0/24");
    await expect(collectors.getByLabel("Opdracht om te scannen toe te staan")).toContainText("collector enable --subnet 10.250.77.0/24");

    // De nagebootste collector meldt zich, scant en rapporteert.
    const { scopes } = await config();
    expect(scopes).toHaveLength(1);
    expect(scopes[0]).toMatchObject({ cidr: "10.250.77.0/24", due: true, run_for_s: null });
    const scan = { scan_id: randomUUID(), scope_id: scopes[0].id };
    const post = (data: object, auth: Record<string, string> = headers) => request.post("/api/v1/collector/scans", { headers: auth, data: { ...scan, ...data } });
    expect((await post({ state: "running" }, {})).status()).toBe(401);
    expect((await post({ state: "onzin" })).status()).toBe(400);
    const running = await post({ state: "running", hosts_probed: 100, hosts: [
      { ip: "10.250.77.1", mac: "3c:52:82:00:10:01", methods: ["arp", "ping", "snmp"], sys_name: "sw-e2e", sys_descr: "Switch\u0000 OS 1", vendor: "Testmerk", model: "S-24", serial: "E2E-SN-1", category: "network_switch" },
      { ip: "10.250.77.2", mac: "3c:52:82:00:10:02", methods: ["arp"], vendor: "Printmerk", model: "P-9", category: "printer" },
      { ip: "10.250.77.3", methods: ["ping"] },
      { ip: "10.250.78.3", methods: ["ping"] },
    ] });
    expect(running.status(), await running.text()).toBe(200);
    expect(await running.json()).toMatchObject({ continue: true, accepted: 3, rejected: 1 });
    await page.reload();
    await expect(scope).toContainText("Bezig: 100 van 254");
    expect((await post({ state: "completed", hosts_probed: 254 })).status()).toBe(200);

    await page.reload();
    await expect(collectors.getByText("Actief")).toBeVisible();
    await expect(page.getByRole("region", { name: "Scanlogboek" }).getByRole("row", { name: /Testnetwerk/ })).toContainText("254 van 254");
    const found = page.getByRole("region", { name: "Gevonden apparaten" });
    await expect(found.getByRole("link", { name: "Nieuw (2)" })).toBeVisible();

    // Nog niets in de inventaris.
    expect((await supabase.from("components").select("id", { count: "exact", head: true }).eq("org_id", orgId)).count).toBe(2);

    // Bekend apparaat: het voorstel is al gekozen.
    await found.getByRole("link", { name: "Waarschijnlijk bekend (1)" }).click();
    await found.getByRole("link", { name: "Beoordelen 10.250.77.1" }).click();
    const review = page.getByRole("region", { name: "Gevonden op 10.250.77.1" });
    await expect(review).toContainText("zelfde MAC-adres");
    for (const mode of ["light", "dark"] as const) {
      await page.context().addCookies([{ name: "nexora_theme", value: mode, url: new URL(page.url()).origin }]);
      await page.reload();
      await expect(review).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((v) => `${mode}: ${v.id} (${v.nodes.length}×) ${v.nodes[0]?.target}`)).toEqual([]);
    }
    await review.getByRole("button", { name: "Koppelen" }).click();
    await expect(review).toContainText("Hoort bij E2E-SWITCH");

    // Nieuw apparaat toevoegen en een ander negeren.
    await page.goto("/infrastructure/network-scan");
    await found.getByRole("link", { name: "Beoordelen 10.250.77.2" }).click();
    const printer = page.getByRole("region", { name: "Gevonden op 10.250.77.2" });
    await expect(printer.getByLabel("Soort")).toHaveValue("printer");
    await printer.getByLabel("Naam").fill("E2E-PRINTER");
    await printer.getByRole("button", { name: "Toevoegen" }).click();
    await printer.getByRole("link", { name: "E2E-PRINTER" }).click();
    await expect(page.getByRole("heading", { name: "E2E-PRINTER" }).first()).toBeVisible();
    await page.goto("/infrastructure/network-scan");
    await found.getByRole("link", { name: "Beoordelen 10.250.77.3" }).click();
    await page.getByRole("button", { name: "Negeren", exact: true }).click();
    await expect(found.getByRole("link", { name: "Genegeerd (1)" })).toBeVisible();

    const linked = await supabase.from("components").select("vendor,model,hostname,ip_address").eq("name", "E2E-SWITCH").single();
    expect(linked.data).toMatchObject({ vendor: "Testmerk", model: "S-24", hostname: "sw-e2e", ip_address: "10.250.77.1" });

    // Tempo wijzigen.
    await scope.getByRole("link", { name: "Wijzigen Testnetwerk" }).click();
    const edit = page.getByRole("form", { name: "Testnetwerk wijzigen" });
    await edit.getByLabel("Adressen per seconde").fill("5");
    await edit.getByRole("button", { name: "Opslaan" }).click();
    await expect(scope).toContainText("5 per seconde");
    await scope.getByRole("link", { name: "Sluiten Testnetwerk" }).click();
    await expect(edit).toHaveCount(0);

    // Meten: alleen de twee bevestigde apparaten staan op de lijst; het genegeerde niet.
    const measure = async (data: object, auth: Record<string, string> = headers) => request.post("/api/v1/collector/measurements", { headers: auth, data });
    const targets = async () => (await (await measure({ targets: true })).json()).targets as { id: string; ip: string; mac: string | null }[];
    expect((await measure({ targets: true }, {})).status()).toBe(401);
    expect((await measure({ devices: [{ id: "x", reachable: true }] })).status()).toBe(400);
    const list = await targets();
    expect(list.map((item) => item.ip).sort()).toEqual(["10.250.77.1", "10.250.77.2"]);
    const [switchId, printerId] = ["10.250.77.1", "10.250.77.2"].map((ip) => list.find((item) => item.ip === ip)!.id);
    const at = new Date().toISOString();
    const reading = (status: string) => measure({
      devices: [
        { id: switchId, reachable: true, uptime_s: 3600, ports: [{ name: "Gi1", alias: "hal", status, speed_mbps: 1000, in_mbps: 12.5, out_mbps: 3 }],
          neighbours: [{ port: "Gi1", protocol: "lldp", name: "printer-hal", mac: "3C:52:82:00:10:02", remote_port: "eth0" }, { port: "Gi2", protocol: "cdp", name: "vreemd-ap" }] },
        { id: printerId, reachable: false, problem: "other_device" },
        { id: collectorId, reachable: true },
      ],
      metrics: [{ id: switchId, name: "latency_ms", value: 1.2, at }, { id: switchId, name: "cpu_percent", value: 18, at }],
    });
    const result = await reading("up");
    expect(result.status(), await result.text()).toBe(200);
    expect(await result.json()).toMatchObject({ accepted: 2, rejected: 1 });

    await page.goto("/infrastructure/network-scan");
    await expect(collectors).toContainText("Meet 2 apparaten elke minuut");
    await expect(collectors).toContainText("Voor blijvend meten is agent 1.2.0 nodig");
    const found2 = page.getByRole("region", { name: "Gevonden verbindingen" });
    await expect(found2.getByRole("row", { name: /vreemd-ap/ })).toContainText("Niet herkend");
    await expect(found2.getByRole("row", { name: /E2E-PRINTER/ })).toContainText("zelfde MAC-adres");
    await found2.getByRole("button", { name: /^Bevestigen E2E-SWITCH Gi1/ }).click();
    await expect(found2.getByRole("link", { name: "Bevestigd (1)" })).toBeVisible();
    await found2.getByRole("link", { name: /Apparaat kiezen voor E2E-SWITCH Gi2/ }).click();
    await expect(found2.getByLabel("Apparaat op Gi2")).toBeVisible();
    const scanAxe = await new AxeBuilder({ page }).analyze();
    expect(scanAxe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
    const connection = async () => (await supabase.from("topology_connections").select("source_interface,target_interface,status").eq("org_id", orgId)).data;
    expect(await connection()).toEqual([{ source_interface: "Gi1", target_interface: "eth0", status: "active" }]);

    // De kabel gaat eruit: de verbinding in de topologie volgt.
    expect((await reading("down")).status()).toBe(200);
    expect(await connection()).toEqual([{ source_interface: "Gi1", target_interface: "eth0", status: "offline" }]);
    await page.goto(`/infrastructure/environment/${switchId}`);
    await expect(page.getByRole("heading", { name: "E2E-SWITCH" }).locator("..")).toContainText("Online");
    await expect(page.getByRole("row", { name: /Gi1 hal/ })).toContainText("Geen verbinding");
    await expect(page.getByText("Verbinding via Gi1 met E2E-PRINTER is weggevallen.")).toBeVisible();
    for (const mode of ["light", "dark"] as const) {
      await page.context().addCookies([{ name: "nexora_theme", value: mode, url: new URL(page.url()).origin }]);
      await page.reload();
      const results = await new AxeBuilder({ page }).include("main").analyze();
      expect(results.violations.map((v) => `${mode}: ${v.id} (${v.nodes.length}×) ${v.nodes[0]?.target}`)).toEqual([]);
    }
    // De kaart tekent de lijn, elke keer opnieuw, en noemt de verbroken verbinding bij naam.
    for (let i = 0; i < 8; i++) {
      await page.goto(`/topology?focus=${switchId}`);
      await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    }
    await expect(page.locator(".react-flow__edge")).toContainText("verbroken");
    await expect(page.getByRole("region", { name: "Geselecteerd apparaat" }).getByRole("listitem")).toContainText(/Fysiek verbonden met E2E-PRINTER via Gi1\s*Verbroken/);
    await page.goto(`/infrastructure/environment/${printerId}`);
    await expect(page.getByText("op dit adres antwoordt een ander apparaat")).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Stoppen met meten" }).click();
    await expect(page.getByRole("button", { name: "Weer meten" })).toBeVisible();
    expect((await targets()).map((item) => item.ip)).toEqual(["10.250.77.1"]);
    await page.goto("/infrastructure/network-scan");

    // Nu scannen, en uitzetten stopt alles.
    await scope.getByRole("button", { name: "Nu scannen" }).click();
    await expect(scope).toContainText("Aangevraagd");
    expect((await config()).scopes[0]).toMatchObject({ due: true, trigger: "manual" });
    await collectors.getByRole("button", { name: "Uitzetten" }).click();
    await expect(collectors.getByText("Uitgezet")).toBeVisible();
    expect(await config()).toMatchObject({ collector: false, scopes: [] });
    expect(await targets()).toEqual([]);
  });
});
