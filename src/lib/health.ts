/**
 * Hoe gaat het met een apparaat? De databaseview device_overview beslist (ADR 0017): online, offline en onbekend komen
 * alleen uit metingen. Met de hand leg je vast of een apparaat in gebruik is (components.status). Hier alleen de weergave.
 */
import type { Severity } from "@/components/Status";
import type { Environment } from "@/lib/environment";

/** Volgorde gelijk aan health_rank in de view: wat aandacht vraagt eerst. */
export const HEALTH = {
  offline: { label: "Offline", severity: "critical" },
  unknown: { label: "Onbekend", severity: "warning" },
  maintenance: { label: "Onderhoud", severity: "info" },
  online: { label: "Online", severity: "ok" },
  unmeasured: { label: "Niet gemeten", severity: "unknown" },
  retired: { label: "Buiten gebruik", severity: "unknown" },
} as const satisfies Record<string, { label: string; severity: Severity }>;
export type Health = keyof typeof HEALTH;
export const isHealth = (value: string): value is Health => Object.hasOwn(HEALTH, value);
export const toHealth = (value: string | null | undefined): Health => value && isHealth(value) ? value : "unmeasured";

/** Filter uit de URL. Oude links gebruikten de ingevulde status 'active'. */
export function parseHealth(value: string): Health | "" {
  return value === "active" ? "online" : isHealth(value) ? value : "";
}

const LIFECYCLE: Record<string, string> = { active: "In gebruik", maintenance: "Onderhoud", retired: "Buiten gebruik" };
// De demo heeft geen metingen: daar is de ingevulde status de (fictieve) toestand zelf.
const DEMO_STATUS: Record<string, string> = { active: "Online", offline: "Offline", maintenance: "Onderhoud", retired: "Buiten gebruik" };

/** Wat je met de hand mag kiezen. Een oude 'offline' in productie geldt als 'in gebruik'; offline is een meting. */
export function statusField(environment: Environment, current = "active") {
  const options = environment === "demo" ? DEMO_STATUS : LIFECYCLE;
  return { label: environment === "demo" ? "Status" : "Gebruik", options, value: Object.hasOwn(options, current) ? current : "active" };
}
export const canSetStatus = (environment: Environment, status: string) => Object.hasOwn(statusField(environment).options, status);

export type HealthCounts = Record<Health, number> & { total: number; inUse: number; measured: number };
export function countHealth(devices: { health: Health }[]): HealthCounts {
  const counts = { offline: 0, unknown: 0, maintenance: 0, online: 0, unmeasured: 0, retired: 0 };
  for (const device of devices) counts[device.health] += 1;
  const total = devices.length, inUse = total - counts.retired;
  return { ...counts, total, inUse, measured: counts.online + counts.offline + counts.unknown };
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("nl-NL")} ${n === 1 ? one : many}`;
const list = (parts: (string | false)[]) => parts.filter(Boolean).join(", ");

/**
 * De ene zin bovenaan het overzicht. Zegt nooit "alles in orde" over apparaten die niemand meet.
 * `critical` en `warnings` zijn de overige punten (risico's en bevindingen), zonder de offline apparaten.
 */
export function dashboardSummary(counts: HealthCounts, critical: number, warnings: number, offlineLocations: string[]): { severity: Severity; title: string; text: string } {
  const blind = counts.unmeasured ? `${plural(counts.unmeasured, "apparaat wordt", "apparaten worden")} niet gemeten.` : "";
  const points = `${[critical > 0 && plural(critical, "kritiek punt", "kritieke punten"), warnings > 0 && plural(warnings, "waarschuwing", "waarschuwingen")].filter(Boolean).join(" en ")} bij risico's en bevindingen.`;
  if (counts.offline) return {
    severity: "critical", title: `${plural(counts.offline, "apparaat is", "apparaten zijn")} offline`,
    text: [offlineLocations.length === 1 && (counts.offline === 1 ? `Locatie: ${offlineLocations[0]}.` : `Allemaal in ${offlineLocations[0]}.`), critical + warnings > 0 && `Daarnaast ${points}`, blind].filter(Boolean).join(" "),
  };
  if (counts.unknown) return {
    severity: "warning", title: `Van ${plural(counts.unknown, "apparaat is de status", "apparaten is de status")} onbekend`,
    text: [`Er komen geen metingen meer binnen; het kan het apparaat zijn of de verbinding.`, critical + warnings > 0 && `Daarnaast ${points}`, blind].filter(Boolean).join(" "),
  };
  if (critical + warnings) return {
    severity: critical ? "critical" : "warning",
    title: `${counts.measured ? "Geen storingen, wel " : ""}${plural(critical + warnings, "punt dat", "punten die")} aandacht ${critical + warnings === 1 ? "vraagt" : "vragen"}`,
    text: [`${points[0].toUpperCase()}${points.slice(1)}`, blind].filter(Boolean).join(" "),
  };
  if (!counts.measured) return counts.maintenance || !counts.inUse
    ? { severity: "info", title: "Geen metingen", text: list([counts.maintenance > 0 && `${counts.maintenance} in onderhoud`, counts.retired > 0 && `${counts.retired} buiten gebruik`]) + (blind ? `. ${blind}` : ".") }
    : { severity: "unknown", title: "Nog geen enkel apparaat wordt gemeten", text: "NEXORA weet dus niet of ze werken. Sluit een apparaat aan of laat een collector meten." };
  return {
    severity: "ok", title: counts.unmeasured ? "Geen storingen gemeten" : "Alles in orde",
    text: [`${counts.online === 1 ? "Het ene gemeten apparaat is" : `Alle ${counts.online.toLocaleString("nl-NL")} gemeten apparaten zijn`} online${counts.maintenance ? `; ${counts.maintenance} in onderhoud` : ""}.`, blind].filter(Boolean).join(" "),
  };
}
