/**
 * Weergavekeuzes van de topologiepagina in de URL (ADR 0025), zodat een gedeelde link dezelfde kaart toont.
 * Alleen bekende waarden worden overgenomen; de rest valt terug op de standaard. Oude links (q, type, status, groep,
 * focus uit Fase 5) blijven werken.
 */
import { isHealth, parseHealth, type Health } from "@/lib/health";
import { parseGroupMode, type GroupMode } from "@/lib/topology";
import { parseLayout, type LayoutKey } from "@/lib/topology-layout";
import { KINDS, RELATIONS, kindOfType, parseView, type NodeKind, type Relation, type ViewKey } from "@/lib/topology-model";
import { isRangeKey, type RangeKey } from "@/lib/topology-metrics";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const list = <K extends string>(value: string, allowed: Record<K, unknown>) => new Set(value.split(",").filter((v): v is K => !!v && Object.hasOwn(allowed, v)));
const threshold = (value: string, max: number) => { const n = Number.parseFloat(value); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };

export type WorkspaceState = {
  view: ViewKey; layout: LayoutKey | null; group: GroupMode; q: string; only: NodeKind | "all"; hidden: Set<NodeKind>; hiddenRelations: Set<Relation>;
  status: Health | "all"; location: string; network: string; alertsOnly: boolean; application: string;
  minCpu: number | null; minMemory: number | null; minLatency: number | null; focus: string | null;
  range: RangeKey; from: string; to: string;
};

export function parseWorkspace(raw: Record<string, string | string[] | undefined>): WorkspaceState {
  const type = one(raw.type), focus = one(raw.focus), location = one(raw.locatie), network = one(raw.netwerk), app = one(raw.app), range = one(raw.periode);
  // Oude links filterden op componenttype (bijv. ?type=server); nu op soort knooppunt. Beide worden begrepen.
  const only: NodeKind | "all" = Object.hasOwn(KINDS, type) ? type as NodeKind : type && kindOfType(type) !== "other" ? kindOfType(type) : type === "other" ? "other" : "all";
  const status = parseHealth(one(raw.status));
  return {
    view: parseView(one(raw.weergave)), layout: parseLayout(one(raw.indeling)), group: parseGroupMode(one(raw.groep)),
    q: one(raw.q).slice(0, 100), only, hidden: list(one(raw.verberg), KINDS), hiddenRelations: list(one(raw.lijnen), RELATIONS),
    status: status && isHealth(status) ? status : "all",
    location: UUID.test(location) || (location && location.length <= 120) ? location : "", network: UUID.test(network) ? network : "",
    alertsOnly: one(raw.alerts) === "1", application: UUID.test(app) ? app : "",
    minCpu: threshold(one(raw.cpu), 100), minMemory: threshold(one(raw.geheugen), 100), minLatency: threshold(one(raw.latentie), 100_000),
    focus: UUID.test(focus) ? focus : null,
    range: isRangeKey(range) ? range : "24h", from: one(raw.van).slice(0, 40), to: one(raw.tot).slice(0, 40),
  };
}

/** Zet de keuzes terug in een querystring; standaardwaarden blijven weg. */
export function workspaceSearch(s: WorkspaceState): string {
  const p = new URLSearchParams();
  const set = (key: string, value: string | null | undefined, empty = "") => { if (value && value !== empty) p.set(key, value); };
  set("weergave", s.view, "overzicht"); set("indeling", s.layout ?? ""); set("groep", s.group, "none"); set("q", s.q.trim());
  set("type", s.only, "all"); set("verberg", [...s.hidden].sort().join(",")); set("lijnen", [...s.hiddenRelations].sort().join(","));
  set("status", s.status, "all"); set("locatie", s.location); set("netwerk", s.network); set("alerts", s.alertsOnly ? "1" : "");
  set("app", s.application); set("cpu", s.minCpu?.toString()); set("geheugen", s.minMemory?.toString()); set("latentie", s.minLatency?.toString());
  set("focus", s.focus ?? ""); set("periode", s.range, "24h");
  if (s.range === "custom") { set("van", s.from); set("tot", s.to); }
  return p.toString();
}
