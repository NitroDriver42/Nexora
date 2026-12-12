/** Meetgegevens van een apparaat. De toestand bepaalt de database (device_overview); hier alleen de toelichting. */
export type MonitoringState = {
  state: string; last_seen_at: string; interval_s: number; state_since: string; collector_checked_at?: string | null; collector_problem?: string | null;
} | null;

/** Waarom weten we niet dat het apparaat online is? Alleen voor apparaten die een collector meet. */
export function collectorNote(state: MonitoringState, now = Date.now()): string | null {
  if (!state?.collector_checked_at) return null;
  if (now - new Date(state.collector_checked_at).getTime() > 2.5 * state.interval_s * 1000) return "de collector meet nu niet";
  if (state.collector_problem === "other_device") return "op dit adres antwoordt een ander apparaat";
  return state.collector_problem === "no_reply" ? "geeft de collector geen antwoord" : null;
}

/** "zojuist", "12 min geleden", "3 uur geleden", anders datum en tijd. */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "onbekend";
  if (seconds < 60) return "zojuist";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min geleden`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} uur geleden`;
  return new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
}
