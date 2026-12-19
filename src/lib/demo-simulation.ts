/**
 * Demo 2.0 (ADR 0027): de simulatie in de demo-omgeving. De motor zelf draait in de database (app.demo_tick_internal,
 * app.demo_values); dit bestand beschrijft wat de pagina toont en controleert invoer vóór de RPC. De database controleert
 * alles opnieuw en weigert elke simulatiefunctie buiten een demo-organisatie.
 */
import { z } from "zod";
import { m, type Msg } from "@/lib/i18n";

export const SCENARIO_KINDS = [
  "cpu_load", "memory_pressure", "network_congestion", "database_slowdown", "service_degradation",
  "device_offline", "recovery", "traffic_spike", "storage_capacity", "kubernetes_workload",
] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];

/** Soort gedrag per apparaat, gelijk aan app.demo_class in de migratie. */
export type DeviceClass = "network" | "ap" | "workstation" | "server" | "vm" | "database" | "service" | "gateway" | "container" | "kubernetes" | "storage" | "printer" | "other";

export function deviceClass(type: string, name: string): DeviceClass {
  if (["router", "switch", "firewall", "network", "load_balancer"].includes(type)) return "network";
  if (type === "access_point") return "ap";
  if (type === "workstation") return "workstation";
  if (type === "server") return "server";
  if (type === "virtual_machine") return "vm";
  if (type === "database") return "database";
  if (type === "api_gateway") return "gateway";
  if (type === "container") return "container";
  if (type === "kubernetes") return "kubernetes";
  if (type === "storage") return "storage";
  if (type === "application" || type === "cloud_service") return "service";
  if (type === "other" && /(^|-)PRN-|^PRN/.test(name)) return "printer";
  return "other";
}

type KindInfo = { label: Msg; effect: Msg; targets: DeviceClass[] | "all" };

/** Wat een scenario doet en op welke apparaten het werkt (de database controleert database, cluster en opslag). */
export const SCENARIOS: Record<ScenarioKind, KindInfo> = {
  cpu_load: { label: m("Hoge CPU-belasting"), effect: m("CPU naar 80, 93 of 97 %; responstijd loopt op; afhankelijken worden trager."), targets: ["server", "vm", "database", "service", "container", "kubernetes", "network", "workstation"] },
  memory_pressure: { label: m("Geheugendruk"), effect: m("Geheugen naar 86, 94 of 97 %; iets meer CPU en een tragere respons."), targets: ["server", "vm", "database", "service", "container", "kubernetes", "network", "workstation"] },
  network_congestion: { label: m("Netwerkcongestie"), effect: m("Meer verkeer, hogere latentie en pakketverlies; afhankelijken merken latentie en verlies."), targets: ["network", "ap", "server", "vm", "storage"] },
  database_slowdown: { label: m("Tragere database"), effect: m("Querylatentie ×3 tot ×11, minder cachetreffers; applicaties erachter krijgen fouten en vertraging."), targets: ["database"] },
  service_degradation: { label: m("Verminderde dienst"), effect: m("Responstijd en foutpercentage stijgen, minder verzoeken; afhankelijke diensten volgen."), targets: ["service", "gateway", "container", "database"] },
  device_offline: { label: m("Apparaat offline"), effect: m("Het apparaat valt uit (status offline, geen metingen); wat ervan afhangt, krijgt fouten en latentie."), targets: "all" },
  recovery: { label: m("Herstel"), effect: m("Stopt lopende scenario's op dit apparaat geleidelijk en brengt het (en wat er direct van afhangt) weer online."), targets: "all" },
  traffic_spike: { label: m("Verkeerspiek"), effect: m("Verzoeken en verkeer ×1,6 tot ×4; wat erachter zit, krijgt meer belasting."), targets: ["gateway", "service", "container", "network", "database", "server", "vm"] },
  storage_capacity: { label: m("Opslag loopt vol"), effect: m("Opslaggebruik loopt op naar 91, 95 of 99 % en meer IOPS."), targets: ["server", "vm", "database", "storage", "workstation"] },
  kubernetes_workload: { label: m("Kubernetes-belasting"), effect: m("Meer pods, hogere CPU en geheugen, herstarts van containers op het cluster."), targets: ["kubernetes"] },
};

export const INTENSITY: Record<1 | 2 | 3, Msg> = { 1: m("Laag"), 2: m("Middel"), 3: m("Hoog") };
export const SPEEDS = { slow: m("Langzaam"), normal: m("Normaal"), fast: m("Snel") } as const satisfies Record<string, Msg>;
export type Speed = keyof typeof SPEEDS;
/** Seconden tussen twee stappen, gelijk aan app.demo_tick_internal. */
export const SPEED_SECONDS: Record<Speed, number> = { slow: 180, normal: 60, fast: 20 };
export const RECOVERY = { gradual: m("Geleidelijk"), instant: m("Direct") } as const satisfies Record<string, Msg>;
export const SCENARIO_STATUS = {
  scheduled: m("Gepland"), active: m("Actief"), recovering: m("Herstelt"), finished: m("Afgelopen"), stopped: m("Gestopt"),
} as const satisfies Record<string, Msg>;
export type ScenarioStatus = keyof typeof SCENARIO_STATUS;
export const RESET_SCOPES = {
  metrics: { label: m("Metingen"), help: m("Alle demometingen opnieuw uit het model: de laatste 3 uur direct, de rest binnen een minuut.") },
  alerts: { label: m("Alerts"), help: m("Alle alerts en hun geschiedenis van de demo weg; de regels blijven.") },
  topology: { label: m("Topologie"), help: m("Apparaten, afhankelijkheden en verbindingen terug naar de dataset; zelf toegevoegde apparaten verdwijnen.") },
  all: { label: m("Alles"), help: m("Topologie, metingen, alerts, scenario's en snelheid terug naar het begin.") },
} as const satisfies Record<string, { label: Msg; help: Msg }>;
export type ResetScope = keyof typeof RESET_SCOPES;

export const canTarget = (kind: ScenarioKind, cls: DeviceClass) => SCENARIOS[kind].targets === "all" || (SCENARIOS[kind].targets as DeviceClass[]).includes(cls);

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, { message: m("Kies een apparaat uit deze demo.") });
const whole = (min: number, max: number, message: Msg) => z.coerce.number({ message }).int({ message }).min(min, { message }).max(max, { message });

export const scenarioInput = z.object({
  kind: z.enum(SCENARIO_KINDS, { message: m("Kies een bekend scenario.") }),
  component: uuid,
  intensity: whole(1, 3, m("Kies een intensiteit: laag, middel of hoog.")),
  duration: whole(1, 240, m("De duur ligt tussen 1 en 240 minuten.")),
  startIn: whole(0, 1440, m("Een scenario start binnen 24 uur.")),
  recovery: z.enum(["gradual", "instant"], { message: m("Kies geleidelijk of direct herstel.") }),
});
export type ScenarioInput = z.infer<typeof scenarioInput>;

export const controlInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("speed"), speed: z.enum(["slow", "normal", "fast"]) }),
]);

export const resetInput = z.object({ scope: z.enum(["metrics", "alerts", "topology", "all"]), confirm: z.literal("ja", { message: m("Vink aan dat je de demo wilt terugzetten.") }) });

/** Meldingen van de simulatiefuncties die de gebruiker zelf kan oplossen (errcode 22023 of 55P03). */
export function simulationError(error: { code?: string; message?: string }): string | null {
  return (error.code === "22023" || error.code === "55P03") && error.message ? error.message : null;
}

export type ScenarioRow = {
  id: string; kind: string; component_id: string | null; intensity: number; duration_minutes: number; starts_at: string; ends_at: string;
  recovery: string; status: string; stopped_at: string | null; finished_at: string | null; created_at: string;
};

/** Voortgang van een lopend scenario in procenten (0 vóór de start, 100 aan het einde). */
export function scenarioProgress(s: Pick<ScenarioRow, "starts_at" | "ends_at">, now = Date.now()): number {
  const start = Date.parse(s.starts_at), end = Date.parse(s.ends_at);
  if (!(end > start) || now <= start) return 0;
  return Math.min(100, Math.round(((now - start) / (end - start)) * 100));
}

export const isScenarioKind = (value: string): value is ScenarioKind => (SCENARIO_KINDS as readonly string[]).includes(value);
export const isScenarioStatus = (value: string): value is ScenarioStatus => value in SCENARIO_STATUS;
