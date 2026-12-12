// Pure helpers voor de topologiekaart: groeperen, VLAN-afleiding en het tekstoverzicht.
// Bewust zonder React zodat ze los te testen zijn.

import { m, type T } from "@/lib/i18n";

export const GROUP_MODES = { none: m("Eigen indeling"), location: m("Locatie"), type: m("Type"), vlan: m("VLAN") } as const;
export type GroupMode = keyof typeof GROUP_MODES;

export function parseGroupMode(value: string | null | undefined): GroupMode {
  return value && Object.hasOwn(GROUP_MODES, value) ? value as GroupMode : "none";
}

type Device = { id: string; name: string; type: string; location: string | null };
type Link = { source_component_id: string; target_component_id: string; vlan: string | null };
type Dep = { id: string; component_id: string; depends_on_id: string };

/** VLAN's per apparaat, afgeleid uit geregistreerde verbindingen (een apparaat heeft zelf geen VLAN-veld). */
export function vlansByDevice(connections: Link[]): Map<string, string[]> {
  const out = new Map<string, Set<string>>();
  for (const c of connections) {
    const vlan = c.vlan?.trim();
    if (!vlan) continue;
    for (const id of [c.source_component_id, c.target_component_id]) {
      if (!out.has(id)) out.set(id, new Set());
      out.get(id)!.add(vlan);
    }
  }
  return new Map([...out].map(([id, set]) => [id, [...set].sort((a, b) => a.localeCompare(b, "nl", { numeric: true }))]));
}

export function groupKey(device: Device, mode: GroupMode, vlans: Map<string, string[]>, typeLabel: (type: string) => string, t: T): string {
  if (mode === "location") return device.location?.trim() || t("Geen locatie");
  if (mode === "type") return typeLabel(device.type);
  if (mode === "vlan") { const list = vlans.get(device.id); return list?.length ? `VLAN ${list[0]}` : t("Geen VLAN"); }
  return "";
}

export const GROUP_COLUMN_WIDTH = 240;
export const GROUP_ROW_HEIGHT = 92;
export const GROUP_HEADER = 48;
export const GROUP_MAX_ROWS = 10;
const GROUP_GAP = 40;

/**
 * Zet apparaten in kolommen per groep. Groepen staan alfabetisch, met de "Geen …"-groep achteraan.
 * Een groep met meer dan GROUP_MAX_ROWS apparaten krijgt extra kolommen, zodat geen eindeloze strook ontstaat.
 * Lege groepen ontstaan niet: alleen aangeleverde apparaten tellen.
 */
export function groupedLayout(devices: Device[], mode: GroupMode, vlans: Map<string, string[]>, typeLabel: (type: string) => string, t: T) {
  const groups = new Map<string, Device[]>();
  for (const d of devices) {
    const key = groupKey(d, mode, vlans, typeLabel, t);
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const none = new Set([t("Geen locatie"), t("Geen VLAN")]);
  const keys = [...groups.keys()].sort((a, b) => Number(none.has(a)) - Number(none.has(b)) || a.localeCompare(b, t.locale, { numeric: true }));
  const positions = new Map<string, { x: number; y: number }>();
  let x = 0;
  const headers = keys.map((key) => {
    const members = groups.get(key)!.slice().sort((a, b) => a.name.localeCompare(b.name, t.locale));
    const columns = Math.ceil(members.length / GROUP_MAX_ROWS);
    members.forEach((d, i) => positions.set(d.id, { x: x + Math.floor(i / GROUP_MAX_ROWS) * GROUP_COLUMN_WIDTH, y: GROUP_HEADER + (i % GROUP_MAX_ROWS) * GROUP_ROW_HEIGHT }));
    const header = { key, count: members.length, x, y: 0, width: columns * GROUP_COLUMN_WIDTH - 20 };
    x += columns * GROUP_COLUMN_WIDTH + GROUP_GAP;
    return header;
  });
  return { positions, headers };
}

/** Tekstuele weergave van de kaart: per apparaat waar het van afhangt en wat ervan afhangt. */
export function dependencyOverview(devices: Pick<Device, "id">[], deps: Dep[]) {
  const ids = new Set(devices.map((d) => d.id));
  const dependsOn = new Map<string, string[]>();
  const usedBy = new Map<string, string[]>();
  for (const dep of deps) {
    if (!ids.has(dep.component_id) || !ids.has(dep.depends_on_id)) continue;
    dependsOn.set(dep.component_id, [...(dependsOn.get(dep.component_id) ?? []), dep.depends_on_id]);
    usedBy.set(dep.depends_on_id, [...(usedBy.get(dep.depends_on_id) ?? []), dep.component_id]);
  }
  return { dependsOn, usedBy };
}
