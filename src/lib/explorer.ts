/**
 * Infrastructuurverkenner (Redesign 3.0, ADR 0030): de klassen waarin het overzicht apparaten groepeert,
 * en de filters in de URL. Alleen regels zonder server of database, zodat ze te testen zijn.
 */
import { m, type Msg } from "@/lib/i18n";
import { isHealth, type Health } from "@/lib/health";
import { isUuid } from "@/lib/validate";

/** Elke componentsoort hoort bij precies één klasse. De volgorde is de volgorde in de klassenbalk. */
export const ASSET_CLASSES = [
  { key: "servers", label: m("Servers"), types: ["server"] },
  { key: "netwerk", label: m("Netwerkapparatuur"), types: ["firewall", "router", "switch", "access_point", "network", "load_balancer"] },
  { key: "werkplekken", label: m("Werkplekken"), types: ["workstation"] },
  { key: "vm", label: m("Virtuele machines"), types: ["virtual_machine"] },
  { key: "containers", label: m("Containers en clusters"), types: ["container", "kubernetes"] },
  { key: "databases", label: m("Databases"), types: ["database"] },
  { key: "opslag", label: m("Opslag"), types: ["storage"] },
  { key: "cloud", label: m("Cloud en applicaties"), types: ["cloud_service", "application", "api_gateway"] },
  { key: "overig", label: m("Overige infrastructuur"), types: ["other"] },
] as const satisfies readonly { key: string; label: Msg; types: readonly string[] }[];

export type AssetClass = (typeof ASSET_CLASSES)[number]["key"];
const CLASS_KEYS = new Set<string>(ASSET_CLASSES.map((item) => item.key));
export const isAssetClass = (value: string): value is AssetClass => CLASS_KEYS.has(value);

/** De klasse van een componentsoort; een onbekende soort valt onder Overige infrastructuur. */
export function assetClass(type: string): AssetClass {
  return ASSET_CLASSES.find((item) => (item.types as readonly string[]).includes(type))?.key ?? "overig";
}

export const EXPLORER_SORTS = { status: m("Status"), naam: m("Naam"), belasting: m("Belasting"), alerts: m("Open alerts") } as const;
export type ExplorerSort = keyof typeof EXPLORER_SORTS;
const isSort = (value: string): value is ExplorerSort => Object.hasOwn(EXPLORER_SORTS, value);

export type ExplorerParams = { klasse: AssetClass | ""; status: Health | ""; q: string; sort: ExplorerSort; asset: string };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseExplorerParams(raw: Record<string, string | string[] | undefined>): ExplorerParams {
  const klasse = one(raw.klasse), status = one(raw.status), sort = one(raw.sort), asset = one(raw.asset);
  return {
    klasse: isAssetClass(klasse) ? klasse : "",
    status: isHealth(status) ? status : "",
    q: one(raw.q).trim().slice(0, 100),
    sort: isSort(sort) ? sort : "status",
    asset: isUuid(asset) ? asset : "",
  };
}

export const EXPLORER = "/infrastructure";

/** Link naar de verkenner met dezelfde filters, eventueel gewijzigd. Standaardwaarden blijven uit de URL. */
export function explorerHref(params: ExplorerParams, change: Partial<ExplorerParams> = {}) {
  const next = { ...params, ...change };
  const search = new URLSearchParams();
  if (next.klasse) search.set("klasse", next.klasse);
  if (next.status) search.set("status", next.status);
  if (next.q) search.set("q", next.q);
  if (next.sort !== "status") search.set("sort", next.sort);
  if (next.asset) search.set("asset", next.asset);
  const query = search.toString();
  return query ? `${EXPLORER}?${query}` : EXPLORER;
}

/** Een apparaat in de verkenner, met wat de lijst en het detailpaneel nodig hebben. */
export type ExplorerAsset = {
  id: string; name: string; type: string; health: Health; healthRank: number; ip: string | null; location: string | null;
  cpu?: number; memory?: number; alerts: number; critical: number;
};

/** Sorteert een kopie: status volgt health_rank (wat aandacht vraagt eerst), belasting de hoogste van CPU en geheugen. */
export function sortAssets(assets: ExplorerAsset[], sort: ExplorerSort): ExplorerAsset[] {
  const load = (asset: ExplorerAsset) => Math.max(asset.cpu ?? -1, asset.memory ?? -1);
  const byName = (a: ExplorerAsset, b: ExplorerAsset) => a.name.localeCompare(b.name, "nl", { numeric: true });
  const compare: Record<ExplorerSort, (a: ExplorerAsset, b: ExplorerAsset) => number> = {
    status: (a, b) => a.healthRank - b.healthRank || b.critical - a.critical || b.alerts - a.alerts || byName(a, b),
    naam: byName,
    belasting: (a, b) => load(b) - load(a) || byName(a, b),
    alerts: (a, b) => b.critical - a.critical || b.alerts - a.alerts || a.healthRank - b.healthRank || byName(a, b),
  };
  return [...assets].sort(compare[sort]);
}

export type ClassSummary = { key: AssetClass; label: Msg; total: number; health: Record<Health, number>; alerts: number };

/** Telt per klasse hoeveel apparaten er zijn, per status, en hoeveel open alerts. Lege klassen blijven erin. */
export function summarizeClasses(assets: ExplorerAsset[]): ClassSummary[] {
  return ASSET_CLASSES.map(({ key, label, types }) => {
    const members = assets.filter((asset) => (types as readonly string[]).includes(asset.type) || (key === "overig" && assetClass(asset.type) === "overig"));
    const health = { offline: 0, unknown: 0, maintenance: 0, online: 0, unmeasured: 0, retired: 0 } satisfies Record<Health, number>;
    for (const asset of members) health[asset.health] += 1;
    return { key, label, total: members.length, health, alerts: members.reduce((sum, asset) => sum + asset.alerts, 0) };
  });
}

/** Belasting in de verkenner: de laatste meting van de afgelopen 24 uur (topology_metric_latest kijkt hoogstens 2 dagen terug). */
export function metricsSince(now = Date.now()) {
  return new Date(now - 86_400_000).toISOString();
}
