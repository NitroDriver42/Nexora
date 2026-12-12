/**
 * Hoe gaat het met een apparaat? De databaseview device_overview beslist (ADR 0017): online, offline en onbekend komen
 * alleen uit metingen. Met de hand leg je vast of een apparaat in gebruik is (components.status). Hier alleen de weergave.
 */
import type { Severity } from "@/lib/severity";
import type { Environment } from "@/lib/environment";
import type { Msg, T } from "@/lib/i18n";

/** Volgorde gelijk aan health_rank in de view: wat aandacht vraagt eerst. */
export const HEALTH = {
  offline: { label: "Offline", severity: "critical" },
  unknown: { label: "Onbekend", severity: "warning" },
  maintenance: { label: "Onderhoud", severity: "info" },
  online: { label: "Online", severity: "ok" },
  unmeasured: { label: "Niet gemeten", severity: "unknown" },
  retired: { label: "Buiten gebruik", severity: "unknown" },
} as const satisfies Record<string, { label: Msg; severity: Severity }>;
export type Health = keyof typeof HEALTH;
export const isHealth = (value: string): value is Health => Object.hasOwn(HEALTH, value);
export const toHealth = (value: string | null | undefined): Health => value && isHealth(value) ? value : "unmeasured";

/** Filter uit de URL. Oude links gebruikten de ingevulde status 'active'. */
export function parseHealth(value: string): Health | "" {
  return value === "active" ? "online" : isHealth(value) ? value : "";
}

const LIFECYCLE: Record<string, Msg> = { active: "In gebruik", maintenance: "Onderhoud", retired: "Buiten gebruik" };
// De demo heeft geen metingen: daar is de ingevulde status de (fictieve) toestand zelf.
const DEMO_STATUS: Record<string, Msg> = { active: "Online", offline: "Offline", maintenance: "Onderhoud", retired: "Buiten gebruik" };

/** Wat je met de hand mag kiezen. Een oude 'offline' in productie geldt als 'in gebruik'; offline is een meting. */
export function statusField(environment: Environment, current = "active"): { label: Msg; options: Record<string, Msg>; value: string } {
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

/**
 * De ene zin bovenaan het overzicht. Zegt nooit "alles in orde" over apparaten die niemand meet.
 * `critical` en `warnings` zijn de overige punten (risico's en bevindingen), zonder de offline apparaten.
 */
export function dashboardSummary(counts: HealthCounts, critical: number, warnings: number, offlineLocations: string[], t: T): { severity: Severity; title: string; text: string } {
  const blind = counts.unmeasured ? t.plural(counts.unmeasured, "{n} apparaat wordt niet gemeten.", "{n} apparaten worden niet gemeten.") : "";
  const parts = [critical > 0 && t.plural(critical, "{n} kritiek punt", "{n} kritieke punten"), warnings > 0 && t.plural(warnings, "{n} waarschuwing", "{n} waarschuwingen")].filter((part): part is string => !!part);
  const points = t("{list} bij risico's en bevindingen.", { list: parts.length === 2 ? t("{a} en {b}", { a: parts[0], b: parts[1] }) : parts.join("") });
  const besides = critical + warnings > 0 && t("Daarnaast {points}", { points });
  if (counts.offline) return {
    severity: "critical", title: t.plural(counts.offline, "{n} apparaat is offline", "{n} apparaten zijn offline"),
    text: [offlineLocations.length === 1 && (counts.offline === 1 ? t("Locatie: {name}.", { name: offlineLocations[0] }) : t("Allemaal in {name}.", { name: offlineLocations[0] })), besides, blind].filter(Boolean).join(" "),
  };
  if (counts.unknown) return {
    severity: "warning", title: t.plural(counts.unknown, "Van {n} apparaat is de status onbekend", "Van {n} apparaten is de status onbekend"),
    text: [t("Er komen geen metingen meer binnen; het kan het apparaat zijn of de verbinding."), besides, blind].filter(Boolean).join(" "),
  };
  if (critical + warnings) return {
    severity: critical ? "critical" : "warning",
    title: counts.measured
      ? t.plural(critical + warnings, "Geen storingen, wel {n} punt dat aandacht vraagt", "Geen storingen, wel {n} punten die aandacht vragen")
      : t.plural(critical + warnings, "{n} punt dat aandacht vraagt", "{n} punten die aandacht vragen"),
    text: [`${points[0].toUpperCase()}${points.slice(1)}`, blind].filter(Boolean).join(" "),
  };
  if (!counts.measured) return counts.maintenance || !counts.inUse
    ? { severity: "info", title: t("Geen metingen"), text: [counts.maintenance > 0 && t("{n} in onderhoud", { n: t.num(counts.maintenance) }), counts.retired > 0 && t("{n} buiten gebruik", { n: t.num(counts.retired) })].filter(Boolean).join(", ") + (blind ? `. ${blind}` : ".") }
    : { severity: "unknown", title: t("Nog geen enkel apparaat wordt gemeten"), text: t("NEXORA weet dus niet of ze werken. Sluit een apparaat aan of laat een collector meten.") };
  return {
    severity: "ok", title: counts.unmeasured ? t("Geen storingen gemeten") : t("Alles in orde"),
    text: [`${counts.online === 1 ? t("Het ene gemeten apparaat is online") : t("Alle {n} gemeten apparaten zijn online", { n: t.num(counts.online) })}${counts.maintenance ? t("; {n} in onderhoud", { n: t.num(counts.maintenance) }) : ""}.`, blind].filter(Boolean).join(" "),
  };
}
