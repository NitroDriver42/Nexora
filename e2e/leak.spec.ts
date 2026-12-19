import { test, expect, type Page } from "@playwright/test";
import { createTestUser, hasSupabaseEnv, MISSING_ENV } from "./users";

/**
 * Lektest demo <-> productie (master prompt §6.2): herkenbare canary's aan beide kanten; elke pagina en elke
 * detailroute wordt in beide omgevingen geladen en de volledige HTML (inclusief de RSC-payload) mag nooit een
 * canary van de andere kant bevatten. Vereist een draaiende Supabase (NEXT_PUBLIC_SUPABASE_URL/ANON_KEY).
 */

const ROUTES = [
  "/dashboard", "/dashboard?range=30d", "/infrastructure", "/infrastructure/environment", "/infrastructure/environment?hardware=1&sort=status&dir=desc", "/infrastructure/environment?status=unmeasured", "/infrastructure/hardware",
  "/infrastructure/monitoring?range=30d", "/infrastructure/network", "/infrastructure/software", "/infrastructure/history", "/infrastructure/history?soort=change", "/infrastructure/history?soort=event&q=CANARY", "/api/search?q=CANARY", "/api/search?q=LT-UTR", "/api/live",
  "/infrastructure/discovery", "/infrastructure/discovery?categorie=server", "/infrastructure/network-scan", "/infrastructure/network-scan?toon=bekend", "/topology", "/topology?groep=vlan", "/topology?weergave=infrastructuur", "/topology?weergave=metingen&periode=30d",
  "/api/topology?soort=laatste", "/api/topology?soort=tijdlijn&periode=30d", "/api/topology?soort=statistiek&metrics=cpu_percent&perApparaat=1&periode=30d", "/components", "/hardware", "/automation", "/risks", "/audit", "/access",
  "/simulation", "/infrastructure/environment/import", "/settings", "/assistant", "/integrations", "/alerts", "/alerts?status=alle", "/alerts/rules", "/alerts/maintenance",
];
// CSV-exports (ADR 0029) zijn downloads: die worden als verzoek opgehaald in plaats van als pagina geladen.
const EXPORTS = ["/api/export/inventaris", "/api/export/alerts?status=alle", "/api/export/risicos", "/api/export/auditlog"];
// Een apparaat dat alleen in de centrale demo-dataset bestaat (app.demo_catalog).
const DEMO_ONLY_DEVICE = "LT-UTR-001";

type Seeded = { email: string; password: string; prodDevice: string; demoDevice: string };

async function seed(): Promise<Seeded> {
  const email = `lektest-${Date.now()}@example.test`;
  const password = "Lektest-wachtwoord-1";
  const supabase = await createTestUser(email, password);
  const org = await supabase.rpc("create_organization", { p_name: "Canary BV" });
  if (org.error) throw org.error;
  const prod = org.data as string;
  const sandbox = await supabase.rpc("create_demo_organization", { p_org: prod });
  if (sandbox.error) throw sandbox.error;
  const demo = sandbox.data as string;

  const device = async (orgId: string, name: string) => {
    const result = await supabase.from("components").insert({ org_id: orgId, name, type: "server", owner_name: name + "-EIGENAAR", location: name + "-LOCATIE" }).select("id").single();
    if (result.error) throw result.error;
    return result.data.id as string;
  };
  const prodDevice = await device(prod, "PROD-CANARY-SRV");
  const demoDevice = await device(demo, "DEMO-CANARY-SRV");
  for (const [orgId, side, componentId] of [[prod, "PROD", prodDevice], [demo, "DEMO", demoDevice]] as const) {
    const writes = await Promise.all([
      supabase.from("risks").insert({ org_id: orgId, component_id: componentId, title: `${side}-CANARY-RISICO` }),
      // Zonder apparaat: een filter op zichtbare apparaten vangt deze niet af, alleen het organisatiefilter.
      supabase.from("risks").insert({ org_id: orgId, component_id: null, title: `${side}-CANARY-ALGEMEEN-RISICO` }),
      supabase.from("infrastructure_events").insert({ org_id: orgId, component_id: componentId, event_type: "warning", severity: "warning", message: `${side}-CANARY-GEBEURTENIS`, source: "manual" }),
      supabase.from("component_workloads").insert({ org_id: orgId, component_id: componentId, kind: "service", name: `${side}-CANARY-DIENST`, source: "manual" }),
      supabase.from("locations").insert({ org_id: orgId, name: `${side}-CANARY-LOCATIE` }),
      supabase.from("metric_samples").insert({ org_id: orgId, component_id: componentId, metric: "cpu_percent", value: 42, unit: "%", source: "manual" }),
    ]);
    for (const write of writes) if (write.error) throw write.error;
  }
  return { email, password, prodDevice, demoDevice };
}

async function expectCleanExport(page: Page, route: string, forbidden: string[], required: string) {
  const response = await page.request.get(route);
  expect(response.status(), `${route} laadt`).toBe(200);
  const csv = await response.text();
  for (const marker of forbidden) expect(csv, `${route} bevat ${marker}`).not.toContain(marker);
  if (route.includes("inventaris") || route.includes("risicos")) expect(csv, `${route} bevat de eigen kant`).toContain(required);
}

async function expectClean(page: Page, route: string, forbidden: string[]) {
  const response = await page.goto(route);
  expect(response?.status(), `${route} laadt`).toBeLessThan(500);
  const html = await page.content();
  for (const marker of forbidden) expect(html, `${route} bevat ${marker}`).not.toContain(marker);
}

test.describe("lektest demo en productie", () => {
  test.skip(!hasSupabaseEnv, MISSING_ENV);
  test.setTimeout(300_000);

  test("geen enkele route toont gegevens van de andere omgeving", async ({ page }) => {
    const data = await seed();
    const consoleErrors: string[] = [];
    page.on("console", (message) => { 
      // Een apparaat uit de andere omgeving hoort een 404 te geven; elke andere fout telt.
      const foreign = [data.demoDevice, data.prodDevice].some((id) => message.location().url.includes(id)) && message.text().includes("404");
      if (message.type() === "error" && !foreign) consoleErrors.push(message.text());
    });

    await page.goto("/login");
    await page.getByLabel("E-mailadres").fill(data.email);
    await page.getByLabel("Wachtwoord").fill(data.password);
    await page.getByRole("button", { name: "Inloggen" }).click();
    await page.waitForURL(/\/dashboard/);

    // Productie (standaard): geen demo-canary's en geen apparaat uit de demo-dataset.
    await expect(page.getByText("PRODUCTIE", { exact: true })).toBeVisible();
    for (const route of ROUTES) await expectClean(page, route, ["DEMO-CANARY", DEMO_ONLY_DEVICE]);
    for (const route of [`/components/${data.demoDevice}`, `/infrastructure/environment/${data.demoDevice}`, `/hardware/${data.demoDevice}`, `/infrastructure/environment/${data.demoDevice}/hardware`, `/topology?focus=${data.demoDevice}`, `/api/topology?soort=apparaat&id=${data.demoDevice}`]) {
      await expectClean(page, route, ["DEMO-CANARY"]);
    }
    for (const route of EXPORTS) await expectCleanExport(page, route, ["DEMO-CANARY", DEMO_ONLY_DEVICE], "PROD-CANARY");
    await expectClean(page, "/infrastructure/environment?q=PROD-CANARY", ["DEMO-CANARY"]);
    await expect(page.getByRole("link", { name: "PROD-CANARY-SRV", exact: true })).toBeVisible();

    // Wisselen naar demo: bevestiging, oranje indicator, geen productie-canary's.
    await page.getByRole("button", { name: "Demo", exact: true }).click();
    await page.waitForURL(/gewisseld=demo/);
    await expect(page.getByRole("status").filter({ hasText: "demo-omgeving" })).toBeVisible();
    await expect(page.getByText("DEMO · fictieve gegevens")).toBeVisible();
    for (const route of ROUTES) await expectClean(page, route, ["PROD-CANARY"]);
    for (const route of [`/components/${data.prodDevice}`, `/infrastructure/environment/${data.prodDevice}`, `/hardware/${data.prodDevice}`, `/infrastructure/environment/${data.prodDevice}/hardware`, `/topology?focus=${data.prodDevice}`, `/api/topology?soort=apparaat&id=${data.prodDevice}`]) {
      await expectClean(page, route, ["PROD-CANARY"]);
    }
    for (const route of EXPORTS) await expectCleanExport(page, route, ["PROD-CANARY"], "DEMO-CANARY");
    expect((await page.request.get("/api/export/inventaris")).headers()["content-disposition"]).toContain("nexora-demo-inventaris-");
    // De inventaris pagineert per 50: zoek gericht in plaats van op pagina 1 te rekenen.
    await page.goto("/infrastructure/environment?q=DEMO-CANARY");
    await expect(page.getByRole("link", { name: "DEMO-CANARY-SRV", exact: true })).toBeVisible();
    await page.goto(`/infrastructure/environment?q=${DEMO_ONLY_DEVICE}`);
    await expect(page.getByRole("link", { name: DEMO_ONLY_DEVICE, exact: true })).toBeVisible();

    // Terug naar productie: filters vallen weg en de demo verdwijnt weer.
    await page.goto("/infrastructure/environment?q=LT-UTR");
    await page.getByRole("button", { name: "Productie", exact: true }).click();
    await page.waitForURL(/gewisseld=production/);
    expect(new URL(page.url()).searchParams.get("q")).toBeNull();
    await expectClean(page, "/infrastructure/environment", ["DEMO-CANARY", DEMO_ONLY_DEVICE]);

    expect(consoleErrors.filter((text) => !text.includes("favicon"))).toEqual([]);
  });
});
