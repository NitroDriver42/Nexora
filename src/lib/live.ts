/**
 * Live bijwerken (ADR 0017): een open scherm vraagt elke 30 seconden of er iets nieuws is en laat de server alleen dan
 * opnieuw renderen. De detectie zelf draait elke minuut, dus sneller vragen levert niets op.
 */
import type { T } from "@/lib/i18n";

export type LiveState = { alerts: number; critical: number; stamp: string };
export const NO_LIVE_STATE: LiveState = { alerts: 0, critical: 0, stamp: "" };

export const POLL_MS = 30_000;
/** In de demo zet de simulatie tot elke 20 seconden een stap (ADR 0027); een open scherm vraagt dan vaker. */
export const DEMO_POLL_MS = 15_000;
const MAX_DELAY_MS = 5 * 60_000;
/** Na fouten steeds langer wachten, hoogstens vijf minuten. */
export const nextDelay = (failures: number, base = POLL_MS) => Math.min(base * 2 ** Math.min(failures, 10), MAX_DELAY_MS);

/** Een alert die net opengaat, voor de pop-up in de app (ADR 0031). */
export type AlertNews = { activity: number; alert: string; action: "opened" | "reopened" | "unsuppressed"; severity: "warning" | "critical"; title: string; device: string | null };
export type LiveResponse = LiveState & { org: string; pollMs?: number; cursor?: number; news?: AlertNews[] };

const NEWS_ACTIONS = new Set(["opened", "reopened", "unsuppressed"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Hoeveel nieuwe alerts één antwoord hoogstens meegeeft; de rest staat in Alerts. */
export const NEWS_LIMIT = 5;

function parseNews(value: unknown): AlertNews | null {
  if (typeof value !== "object" || value === null) return null;
  const { activity, alert, action, severity, title, device } = value as Record<string, unknown>;
  if (!(typeof activity === "number" && Number.isSafeInteger(activity) && typeof alert === "string" && UUID.test(alert))) return null;
  if (!(typeof action === "string" && NEWS_ACTIONS.has(action) && (severity === "warning" || severity === "critical") && typeof title === "string")) return null;
  return { activity, alert, action: action as AlertNews["action"], severity, title: title.slice(0, 300), device: typeof device === "string" ? device.slice(0, 120) : null };
}

export function parseLiveResponse(value: unknown): LiveResponse | null {
  if (typeof value !== "object" || value === null) return null;
  const { org, alerts, critical, stamp, pollMs, cursor, news } = value as Record<string, unknown>;
  if (!(typeof org === "string" && typeof alerts === "number" && typeof critical === "number" && typeof stamp === "string")) return null;
  const state: LiveResponse = { org, alerts, critical, stamp };
  // Alleen een redelijke tussentijd overnemen; anders de standaard.
  if (typeof pollMs === "number" && pollMs >= 10_000 && pollMs <= POLL_MS) state.pollMs = pollMs;
  if (typeof cursor === "number" && Number.isSafeInteger(cursor) && cursor >= 0) state.cursor = cursor;
  if (Array.isArray(news)) state.news = news.slice(0, NEWS_LIMIT).map(parseNews).filter((item): item is AlertNews => item !== null);
  return state;
}

/** Leest de cursor uit de URL van /api/live: alleen cijfers, anders geen. */
export function parseCursor(value: string | null): number | null {
  if (!value || !/^\d{1,15}$/.test(value)) return null;
  return Number(value);
}

/** Pop-ups in deze browser: aan voor alles, alleen kritiek, of uit. Bewaard in localStorage. */
export type PopupSetting = "all" | "critical" | "off";
export const POPUP_KEY = "nexora_alert_popups";
export const parsePopupSetting = (value: string | null | undefined): PopupSetting => (value === "critical" || value === "off" ? value : "all");
/** Welke nieuwe alerts een pop-up krijgen: volgens de instelling, de nieuwste eerst, en elke alert één keer. */
export function popupsFor(news: readonly AlertNews[], setting: PopupSetting, shown: ReadonlySet<string>): AlertNews[] {
  if (setting === "off") return [];
  const seen = new Set(shown);
  return [...news].sort((a, b) => b.activity - a.activity).filter((item) => {
    if (setting === "critical" && item.severity !== "critical") return false;
    if (seen.has(item.alert)) return false;
    seen.add(item.alert);
    return true;
  });
}

/** Voor schermlezers. Alleen bij een verandering uitgesproken. */
export function announceAlerts(state: Pick<LiveState, "alerts" | "critical">, t: T) {
  if (!state.alerts) return t("Geen actieve alerts meer.");
  return `${t.plural(state.alerts, "{n} actieve alert", "{n} actieve alerts")}${state.critical ? t(", waarvan {n} kritiek", { n: state.critical }) : ""}.`;
}

const IDLE_MS = 60_000;
/** Is iemand bezig? Dan wacht het bijwerken: slepen, zoeken en typen gaan voor. Een veld dat een minuut stil is, telt niet. */
export function isBusy(doc: Pick<Document, "activeElement" | "querySelector">, pointerDown: boolean, idleMs: number) {
  if (pointerDown || doc.querySelector("dialog[open]")) return true;
  return idleMs < IDLE_MS && !!doc.activeElement?.matches("input,textarea,select");
}
