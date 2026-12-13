import type { T } from "@/lib/i18n";

/** Meetgegevens van een apparaat. De toestand bepaalt de database (device_overview); hier alleen de toelichting. */
export type MonitoringState = {
  state: string; last_seen_at: string; interval_s: number; state_since: string; collector_checked_at?: string | null; collector_problem?: string | null;
} | null;

/** Waarom weten we niet dat het apparaat online is? Alleen voor apparaten die een collector meet. */
export function collectorNote(state: MonitoringState, t: T, now = Date.now()): string | null {
  if (!state?.collector_checked_at) return null;
  if (now - new Date(state.collector_checked_at).getTime() > 2.5 * state.interval_s * 1000) return t("de collector meet nu niet");
  if (state.collector_problem === "other_device") return t("op dit adres antwoordt een ander apparaat");
  return state.collector_problem === "no_reply" ? t("geeft de collector geen antwoord") : null;
}

/** "zojuist", "12 min geleden", "3 uur geleden", anders datum en tijd. */
export function relativeTime(iso: string, t: T, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return t("onbekend");
  if (seconds < 60) return t("zojuist");
  if (seconds < 3600) return t("{n} min geleden", { n: Math.floor(seconds / 60) });
  if (seconds < 86_400) return t("{n} uur geleden", { n: Math.floor(seconds / 3600) });
  return t.dateTime(iso, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
}
