/**
 * Garantie van apparaten: de einddatum staat in `components.warranty_until`. Rekent in hele dagen, in Nederlandse tijd.
 * Een apparaat dat buiten gebruik is, telt niet mee: daar is een verlopen garantie geen aandachtspunt.
 */
import { m } from "@/lib/i18n";
import type { Severity } from "@/lib/severity";

/** Zoveel dagen vooraf heet de garantie "bijna verlopen": genoeg tijd om te verlengen of te vervangen. */
export const WARRANTY_SOON_DAYS = 90;

export type WarrantyState = "verlopen" | "binnenkort" | "geldig";
/** De keuzes in het filter van de inventaris (`?garantie=`). */
export const WARRANTY_FILTERS = { binnenkort: m("Garantie loopt af"), verlopen: m("Garantie verlopen") } as const;
export type WarrantyFilter = keyof typeof WARRANTY_FILTERS;

export const WARRANTY_STATUS = {
  verlopen: { severity: "warning", label: m("Verlopen") },
  binnenkort: { severity: "info", label: m("Loopt binnenkort af") },
  geldig: { severity: "ok", label: m("Geldig") },
} as const satisfies Record<WarrantyState, { severity: Severity; label: string }>;

/** De grenzen als datum (JJJJ-MM-DD): vandaag en de laatste dag die nog "binnenkort" is. */
export function warrantyWindow(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const last = new Date(`${today}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + WARRANTY_SOON_DAYS);
  return { today, soon: last.toISOString().slice(0, 10) };
}

/** De laatste garantiedag telt nog mee als geldig. */
export function warrantyState(until: string | null | undefined, now = new Date()): WarrantyState | null {
  if (!until) return null;
  const { today, soon } = warrantyWindow(now);
  return until < today ? "verlopen" : until <= soon ? "binnenkort" : "geldig";
}

/** Een datum uit een formulier: leeg mag, anders een bestaande dag (JJJJ-MM-DD). */
export function validDate(value: string | null) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
