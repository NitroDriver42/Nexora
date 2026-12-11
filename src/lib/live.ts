/**
 * Live bijwerken (ADR 0017): een open scherm vraagt elke 30 seconden of er iets nieuws is en laat de server alleen dan
 * opnieuw renderen. De detectie zelf draait elke minuut, dus sneller vragen levert niets op.
 */
export type LiveState = { alerts: number; critical: number; stamp: string };
export const NO_LIVE_STATE: LiveState = { alerts: 0, critical: 0, stamp: "" };

export const POLL_MS = 30_000;
const MAX_DELAY_MS = 5 * 60_000;
/** Na fouten steeds langer wachten, hoogstens vijf minuten. */
export const nextDelay = (failures: number) => Math.min(POLL_MS * 2 ** Math.min(failures, 10), MAX_DELAY_MS);

export function parseLiveResponse(value: unknown): (LiveState & { org: string }) | null {
  if (typeof value !== "object" || value === null) return null;
  const { org, alerts, critical, stamp } = value as Record<string, unknown>;
  return typeof org === "string" && typeof alerts === "number" && typeof critical === "number" && typeof stamp === "string" ? { org, alerts, critical, stamp } : null;
}

/** Voor schermlezers. Alleen bij een verandering uitgesproken. */
export function announceAlerts(state: Pick<LiveState, "alerts" | "critical">) {
  if (!state.alerts) return "Geen actieve alerts meer.";
  return `${state.alerts} actieve ${state.alerts === 1 ? "alert" : "alerts"}${state.critical ? `, waarvan ${state.critical} kritiek` : ""}.`;
}

const IDLE_MS = 60_000;
/** Is iemand bezig? Dan wacht het bijwerken: slepen, zoeken en typen gaan voor. Een veld dat een minuut stil is, telt niet. */
export function isBusy(doc: Pick<Document, "activeElement" | "querySelector">, pointerDown: boolean, idleMs: number) {
  if (pointerDown || doc.querySelector("dialog[open]")) return true;
  return idleMs < IDLE_MS && !!doc.activeElement?.matches("input,textarea,select");
}
