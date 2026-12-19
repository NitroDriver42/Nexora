/**
 * Alerts, regels en onderhoudsvensters (master prompt §9.2-9.4, ADR 0013).
 * De database beslist (evaluatie, tijdzones, rechten); hier staan labels, URL-parameters en invoercontrole.
 */
import { z } from "zod";
import type { Severity } from "@/lib/severity";
import { m, type Msg, type T } from "@/lib/i18n";

export const ALERTS = "/alerts";
export const alertHref = (id: string) => `${ALERTS}/${id}`;

type ThresholdSpec = { unit: "%" | "ms" | "dagen"; min: number; max: number; step: number; default: number; label: Msg };
const percent = (fallback: number, min = 1): ThresholdSpec => ({ unit: "%", min, max: 100, step: 0.1, default: fallback, label: m("Drempel (%)") });
const millis = (fallback: number): ThresholdSpec => ({ unit: "ms", min: 1, max: 60_000, step: 1, default: fallback, label: m("Drempel (ms)") });

export const RULE_TYPES = {
  offline: { label: "Apparaat offline", threshold: null, duration: true, help: "Gemeten via de agent, de ingest-API of de collector: geen teken van leven meer." },
  heartbeat_missing: { label: "Heartbeat ontbreekt", threshold: null, duration: true, help: "Heartbeat is te laat, maar het apparaat telt nog niet als offline." },
  connection_down: { label: "Verbinding weggevallen", threshold: null, duration: true, help: "Een bevestigde verbinding tussen twee apparaten is weg, terwijl het apparaat aan de andere kant nog werkt. Werkt alleen voor poorten die de collector via SNMP leest." },
  cpu_high: { label: "Hoge CPU-belasting", threshold: percent(90), duration: true, help: "Alle metingen in de periode liggen op of boven de drempel." },
  memory_high: { label: "Hoog geheugengebruik", threshold: percent(90), duration: true, help: "Alle metingen in de periode liggen op of boven de drempel." },
  disk_full: { label: "Schijf bijna vol", threshold: percent(90), duration: true, help: "Gebruikte opslag op of boven de drempel." },
  latency_high: { label: "Hoge latentie", threshold: millis(100), duration: true, help: "Alle latentiemetingen in de periode liggen op of boven de drempel. Komt van de collector of de agent." },
  packet_loss_high: { label: "Pakketverlies", threshold: percent(2, 0.1), duration: true, help: "Al het gemeten pakketverlies in de periode ligt op of boven de drempel." },
  error_rate_high: { label: "Hoog foutpercentage", threshold: percent(5, 0.1), duration: true, help: "Alleen voor diensten die een foutpercentage melden, zoals API-gateways en applicaties." },
  response_time_high: { label: "Trage responstijd", threshold: millis(500), duration: true, help: "Alleen voor diensten die hun responstijd melden. Alle metingen in de periode liggen op of boven de drempel." },
  cert_expiring: { label: "Certificaat verloopt", threshold: { unit: "dagen", min: 1, max: 365, step: 1, default: 30, label: m("Dagen vooraf") }, duration: false, help: "Op basis van de vervaldatum die bij het apparaat staat." },
  os_outdated: { label: "Verouderd besturingssysteem", threshold: null, duration: false, help: "Apparaten die als verouderd zijn gemarkeerd." },
} as const satisfies Record<string, { label: Msg; threshold: ThresholdSpec | null; duration: boolean; help: Msg }>;
export type RuleType = keyof typeof RULE_TYPES;
export const isRuleType = (value: string): value is RuleType => Object.hasOwn(RULE_TYPES, value);
/** Eenheid achter een drempel: % en ms blijven, dagen wordt vertaald. */
export const thresholdUnit = (unit: ThresholdSpec["unit"], t: T) => (unit === "dagen" ? t("dagen") : unit);

export const ALERT_SEVERITY: Record<string, Msg> = { warning: "Waarschuwing", critical: "Kritiek" };
export const alertSeverity = (severity: string): Severity => (severity === "critical" ? "critical" : "warning");

/** Wat iemand ziet: opgelost gaat voor onderdrukt, dat gaat voor gesnoozed, dat gaat voor bevestigd. */
export type AlertState = "open" | "acknowledged" | "snoozed" | "suppressed" | "resolved";
export const STATE_LABEL: Record<AlertState, Msg> = {
  open: "Open", acknowledged: "Bevestigd", snoozed: "Gesnoozed", suppressed: "Onderdrukt", resolved: "Opgelost",
};
export function alertState(alert: { status: string; suppressed_reason: string | null; snoozed_until: string | null }, now = Date.now()): AlertState {
  if (alert.status === "resolved") return "resolved";
  if (alert.suppressed_reason) return "suppressed";
  if (alert.snoozed_until && Date.parse(alert.snoozed_until) > now) return "snoozed";
  return alert.status === "acknowledged" ? "acknowledged" : "open";
}
export const SUPPRESSED_LABEL: Record<string, Msg> = { maintenance: "in onderhoud", parent_down: "bovenliggend apparaat offline" };

export const ACTIVITY_LABEL: Record<string, Msg> = {
  opened: "Geopend", reopened: "Opnieuw geopend", acknowledged: "Bevestigd", snoozed: "Gesnoozed", unsnoozed: "Snooze beëindigd",
  resolved: "Opgelost", auto_resolved: "Automatisch opgelost", suppressed: "Onderdrukt", unsuppressed: "Niet meer onderdrukt",
};

export const SNOOZE_OPTIONS = [[60, m("1 uur")], [240, m("4 uur")], [1440, m("1 dag")], [10080, m("1 week")]] as const;
export const SNOOZE_MINUTES = new Set<number>([0, ...SNOOZE_OPTIONS.map(([minutes]) => minutes)]);

// Lijst: filters in de URL ------------------------------------------------------------------------

export const ALERT_FILTERS = { actief: m("Actief"), open: m("Open"), bevestigd: m("Bevestigd"), onderdrukt: m("Onderdrukt"), opgelost: m("Opgelost"), alle: m("Alle") } as const;
export type AlertFilter = keyof typeof ALERT_FILTERS;
export const ALERT_PAGE_SIZE = 50;
export type AlertParams = { filter: AlertFilter; severity: "" | "warning" | "critical"; q: string; page: number };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseAlertParams(raw: Record<string, string | string[] | undefined>): AlertParams {
  const filter = one(raw.status), severity = one(raw.ernst);
  const page = Number.parseInt(one(raw.page), 10);
  return {
    filter: Object.hasOwn(ALERT_FILTERS, filter) ? filter as AlertFilter : "actief",
    severity: severity === "warning" || severity === "critical" ? severity : "",
    q: one(raw.q).trim().slice(0, 100),
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}

export function alertsHref(params: AlertParams, change: Partial<AlertParams> = {}) {
  const next = { ...params, ...change };
  const search = new URLSearchParams();
  if (next.filter !== "actief") search.set("status", next.filter);
  if (next.severity) search.set("ernst", next.severity);
  if (next.q) search.set("q", next.q);
  if (next.page > 1) search.set("page", String(next.page));
  const query = search.toString();
  return query ? `${ALERTS}?${query}` : ALERTS;
}

/** De lijst met dezelfde filters en één alert open in het onderzoekspaneel (Redesign 3.0, ADR 0030). */
export function alertFocusHref(params: AlertParams, id: string) {
  const base = alertsHref(params);
  return `${base}${base.includes("?") ? "&" : "?"}alert=${encodeURIComponent(id)}`;
}

// Onderhoudsvensters -------------------------------------------------------------------------------

export const WEEKDAYS = [[1, m("ma")], [2, m("di")], [3, m("wo")], [4, m("do")], [5, m("vr")], [6, m("za")], [7, m("zo")]] as const;
const DAY_NAME: Record<number, Msg> = Object.fromEntries(WEEKDAYS);

const dateTime = (iso: string, t: T) => t.dateTime(iso, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
const date = (iso: string, t: T) => t.date(iso, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Amsterdam" });
export const formatDateTime = (iso: string, t: T) => dateTime(iso, t);

export function formatMinutes(minutes: number, t: T) {
  if (minutes <= 0) return t("{n} min", { n: 0 });
  if (minutes % 1440 === 0) return minutes === 1440 ? t("1 dag") : t("{n} dagen", { n: minutes / 1440 });
  if (minutes % 60 === 0) return minutes === 60 ? t("1 uur") : t("{n} uur", { n: minutes / 60 });
  return minutes > 60 ? t("{h} uur {m} min", { h: Math.floor(minutes / 60), m: minutes % 60 }) : t("{n} min", { n: minutes });
}

export type WindowSchedule = {
  recurrence: string; starts_at: string; ends_at: string | null; weekdays: number[] | null; start_time: string | null; duration_minutes: number | null;
};

/** Leesbare omschrijving, bijvoorbeeld "Elke ma, wo om 22:00, 3 uur". */
export function describeSchedule(w: WindowSchedule, t: T) {
  if (w.recurrence === "once") return t("{from} tot {to}", { from: dateTime(w.starts_at, t), to: w.ends_at ? dateTime(w.ends_at, t) : "—" });
  const time = (w.start_time ?? "").slice(0, 5);
  const length = w.duration_minutes ? formatMinutes(w.duration_minutes, t) : "";
  const days = w.recurrence === "daily" ? t("Elke dag") : t("Elke {days}", { days: [...(w.weekdays ?? [])].sort((a, b) => a - b).map((d) => DAY_NAME[d] ? t(DAY_NAME[d]) : "?").join(", ") });
  const until = w.ends_at ? ` · ${t("tot {date}", { date: date(w.ends_at, t) })}` : "";
  return `${t("{days} om {time}, {length}", { days, time, length })}${until}`;
}

/** "2026-12-14T22:00" (datetime-local, lokale tijd) naar invoer die Postgres in Europe/Amsterdam leest. */
export function localDateTime(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value.trim());
  if (!match) return null;
  const parsed = new Date(`${match[1]}T${match[2]}:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 16) !== `${match[1]}T${match[2]}`) return null;
  return `${match[1]} ${match[2]}:00 Europe/Amsterdam`;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, m("Kies een tijd."));

export const windowSchema = z.discriminatedUnion("recurrence", [
  z.object({
    recurrence: z.literal("once"),
    starts: z.string().transform((v, ctx) => localDateTime(v) ?? (ctx.addIssue({ code: "custom", message: m("Kies een begin.") }), z.NEVER)),
    ends: z.string().transform((v, ctx) => localDateTime(v) ?? (ctx.addIssue({ code: "custom", message: m("Kies een einde.") }), z.NEVER)),
  }).refine((v) => v.ends.slice(0, 16) > v.starts.slice(0, 16), { message: m("Het einde moet na het begin liggen.") })
    .refine((v) => Date.parse(`${v.ends.slice(0, 10)}T00:00Z`) - Date.parse(`${v.starts.slice(0, 10)}T00:00Z`) <= 30 * 86_400_000,
      { message: m("Eenmalig onderhoud duurt hoogstens 30 dagen; gebruik anders een terugkerend venster.") }),
  z.object({
    recurrence: z.enum(["daily", "weekly"]),
    startTime: time,
    duration: z.coerce.number().int().min(5, m("Minstens 5 minuten.")).max(1440, m("Hoogstens 24 uur.")),
    weekdays: z.array(z.coerce.number().int().min(1).max(7)).max(7),
  }).refine((v) => v.recurrence === "daily" || v.weekdays.length > 0, { message: m("Kies minstens één weekdag.") }),
]);

export const ruleSettingsSchema = z.object({
  name: z.string().trim().min(1, m("Geef de regel een naam.")).max(120, m("Hoogstens 120 tekens.")),
  severity: z.enum(["warning", "critical"], { message: m("Kies een ernst.") }),
  duration: z.coerce.number().int().min(0, m("Duur kan niet negatief zijn.")).max(1440, m("Hoogstens 1440 minuten.")),
  enabled: z.boolean(),
});

/** Drempel controleren tegen het regeltype; null als het type geen drempel heeft. */
export function parseThreshold(type: RuleType, raw: string, t: T): { ok: true; value: number | null } | { ok: false; error: string } {
  const spec = RULE_TYPES[type].threshold;
  if (!spec) return { ok: true, value: null };
  const value = Number(raw.replace(",", "."));
  if (!raw.trim() || !Number.isFinite(value)) return { ok: false, error: t("Vul een drempel in.") };
  if (value < spec.min || value > spec.max) return { ok: false, error: t("De drempel ligt tussen {min} en {max} {unit}.", { min: t.num(spec.min), max: t.num(spec.max), unit: thresholdUnit(spec.unit, t) }) };
  if (spec.step === 1 && !Number.isInteger(value)) return { ok: false, error: spec.unit === "dagen" ? t("Gebruik hele dagen.") : t("Gebruik hele milliseconden.") };
  return { ok: true, value };
}

/** Beschikbaarheid als tekst; zonder metingen geen getal. */
export function formatAvailability(value: number | null | undefined, t: T) {
  if (value == null) return t("Niet gemeten");
  return `${t.num(value, { minimumFractionDigits: value === 100 ? 0 : 2, maximumFractionDigits: 2 })} %`;
}

export function formatSeconds(seconds: number, t: T) {
  return seconds > 0 && seconds < 60 ? `${seconds} s` : formatMinutes(Math.round(seconds / 60), t);
}
