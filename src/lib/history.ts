/**
 * Geschiedenis (ADR 0017): één tijdlijn uit gebeurtenissen, inventarisaties en wijzigingen. De database levert de rijen
 * (infrastructure_history); hier de filters uit de URL en de vertaling van velden en waarden.
 */
import { WORKLOAD_TYPES, CONNECTION_TYPES, CONNECTION_STATUS, CRIT, TYPES } from "@/lib/types";
import { isUuid } from "@/lib/validate";
import { m, type Msg, type T } from "@/lib/i18n";

export const HISTORY = "/infrastructure/history";
export const HISTORY_PAGE = 50;
export const KINDS = { event: m("Gebeurtenissen"), scan: m("Inventarisaties"), change: m("Wijzigingen") } as const;
export type Kind = keyof typeof KINDS;
export type HistoryParams = { kind: Kind | ""; device: string; q: string; from: string; to: string; before: string; key: string };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const day = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : "";
};

export function parseHistoryParams(raw: Record<string, string | string[] | undefined>): HistoryParams {
  const kind = one(raw.soort), device = one(raw.apparaat), before = one(raw.voor), key = one(raw.na);
  const cursor = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(before) && !Number.isNaN(Date.parse(before)) && /^(event|scan|audit):[0-9a-f-]{1,40}$/.test(key);
  return {
    kind: Object.hasOwn(KINDS, kind) ? kind as Kind : "", device: isUuid(device) ? device.toLowerCase() : "",
    q: one(raw.q).trim().slice(0, 100), from: day(one(raw.van)), to: day(one(raw.tot)),
    before: cursor ? before : "", key: cursor ? key : "",
  };
}

/** Link met deze filters. Een gewijzigd filter begint weer bovenaan. */
export function historyHref(params: HistoryParams, change: Partial<HistoryParams> = {}) {
  const next = { ...params, before: "", key: "", ...change };
  const search = new URLSearchParams();
  for (const [name, value] of [["soort", next.kind], ["apparaat", next.device], ["q", next.q], ["van", next.from], ["tot", next.to], ["voor", next.before], ["na", next.key]]) if (value) search.set(name, value);
  const query = search.toString();
  return query ? `${HISTORY}?${query}` : HISTORY;
}

/** Een kalenderdag in Nederland naar een tijdstip. `next` geeft het begin van de volgende dag, zodat "tot en met" klopt. */
export function dayStart(value: string, next = false): string | undefined {
  if (!value) return undefined;
  const base = new Date(`${value}T00:00:00Z`);
  if (next) base.setUTCDate(base.getUTCDate() + 1);
  // Het verschil met UTC is 1 of 2 uur; probeer beide en kies de middernacht die klopt.
  for (const offset of [2, 1]) {
    const at = new Date(base.getTime() - offset * 3_600_000);
    if (at.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }) === "00:00") return at.toISOString();
  }
  return base.toISOString();
}

const ACTION: Record<string, Msg> = { INSERT: "toegevoegd", UPDATE: "gewijzigd", DELETE: "verwijderd" };
const SUBJECT: Record<string, Msg> = {
  components: "Apparaat", dependencies: "Afhankelijkheid", topology_connections: "Verbinding", component_workloads: "Workload", locations: "Locatie",
  networks: "Netwerk", collectors: "Collector", discovery_scopes: "Scanbereik", discovery_candidates: "Gevonden apparaat", network_neighbours: "Verbindingsvoorstel",
  maintenance_windows: "Onderhoudsvenster",
};
export const describeChange = (subject: string | null, action: string | null, t: T) => t("{subject} {action}", { subject: t(SUBJECT[subject ?? ""] ?? "Gegevens"), action: t(ACTION[action ?? ""] ?? "gewijzigd") });

const FIELD: Record<string, Msg> = {
  name: "Naam", type: "Type", hostname: "Hostname", ip_address: "IP-adres", mac_address: "MAC-adres", os_or_version: "Versie of OS", location: "Locatie", location_id: "Locatie",
  description: "Omschrijving", criticality: "Belang", owner_name: "Eigenaar", owner_user_id: "Eigenaar (gebruiker)", status: "Status", is_outdated: "Verouderd", cert_expires_on: "Certificaat verloopt op",
  documentation_url: "Documentatie", vendor: "Leverancier", model: "Model", monitoring_source: "Bron van de meting", discovered: "Automatisch gevonden", network_id: "Netwerk", department: "Afdeling",
  purchased_on: "Aangeschaft op", warranty_until: "Garantie tot", collector_monitoring: "Meten door collector", component_id: "Apparaat", depends_on_id: "Hangt af van", note: "Notitie",
  source_component_id: "Van", target_component_id: "Naar", kind: "Soort", connection_type: "Type verbinding", source_interface: "Poort van", target_interface: "Poort naar", label: "Label", vlan: "VLAN",
  subnet: "Subnet", version: "Versie", source: "Bron", last_verified_at: "Laatst gecontroleerd", city: "Plaats", address: "Adres", cidr: "Adresbereik", vlan_id: "VLAN", gateway: "Gateway", dns_servers: "DNS-servers",
  purpose: "Doel", enabled: "Ingeschakeld", local_subnets: "Lokale netwerken", snmp_subnets: "SNMP-netwerken", interval_minutes: "Interval (min)", rate_per_second: "Pakketten per seconde",
  window_start: "Tijdvenster vanaf", window_end: "Tijdvenster tot", use_snmp: "SNMP gebruiken", scan_requested_at: "Scan aangevraagd", decided_by: "Beslist door", connection_id: "Verbinding",
  scope_type: "Geldt voor", component_type: "Apparaattype", recurrence: "Herhaling", starts_at: "Begin", ends_at: "Einde", weekdays: "Weekdagen", start_time: "Starttijd", duration_minutes: "Duur (min)", timezone: "Tijdzone",
};
export const fieldLabel = (field: string, t: T) => Object.hasOwn(FIELD, field) ? t(FIELD[field]) : field;

const VALUE: Record<string, Record<string, Msg>> = {
  "components.status": { active: "In gebruik", offline: "Offline (ingevuld)", maintenance: "Onderhoud", retired: "Buiten gebruik" },
  "topology_connections.status": CONNECTION_STATUS,
  "discovery_candidates.status": { new: "Nieuw", accepted: "Toegevoegd", ignored: "Genegeerd" },
  "network_neighbours.status": { new: "Nieuw", accepted: "Bevestigd", ignored: "Genegeerd" },
  "components.criticality": CRIT, "components.type": TYPES, "topology_connections.connection_type": CONNECTION_TYPES,
  "topology_connections.kind": { physical: "Fysiek", logical: "Logisch" }, "component_workloads.kind": WORKLOAD_TYPES,
  "component_workloads.status": { running: "Actief", stopped: "Gestopt", degraded: "Gedegradeerd", registered: "Geregistreerd", unknown: "Onbekend" },
};

export type Change = { field: string; old: unknown; new: unknown };
export const toChanges = (value: unknown): Change[] => Array.isArray(value)
  ? value.filter((row): row is Change => typeof row === "object" && row !== null && typeof (row as Change).field === "string") : [];

/** Alle verwijzingen (id's) in wijzigingen, om ze in één keer naar een naam om te zetten. */
export function referencedIds(changes: Change[]) {
  return [...new Set(changes.flatMap((change) => [change.old, change.new]).filter((value): value is string => typeof value === "string" && isUuid(value)))];
}

export function formatValue(subject: string | null, field: string, value: unknown, names: Map<string, string>, t: T): string {
  if (value === null || value === undefined || value === "") return t("leeg");
  if (typeof value === "boolean") return value ? t("ja") : t("nee");
  if (Array.isArray(value)) return value.length ? value.map(String).join(", ") : t("leeg");
  if (typeof value === "object") return t("gewijzigd");
  const text = String(value);
  if (isUuid(text)) return names.get(text) ?? t("niet meer aanwezig");
  const known = VALUE[`${subject}.${field}`];
  if (known && Object.hasOwn(known, text)) return t(known[text]);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return t.date(`${text}T12:00:00Z`, { day: "numeric", month: "short", year: "numeric" });
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return t.dateTime(text, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}
