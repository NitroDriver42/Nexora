import Status from "@/components/Status";
import type { T } from "@/lib/i18n";
import { WARRANTY_STATUS, warrantyState } from "@/lib/warranty";

/** De einddatum van de garantie, met een melding als die bijna of al verlopen is. */
export default function WarrantyDate({ until, retired = false, t }: { until: string | null; retired?: boolean; t: T }) {
  const state = warrantyState(until);
  if (!until || !state) return <span className="text-mu">—</span>;
  return <span className="inline-flex flex-wrap items-center gap-x-2">
    <span className="mono">{t.date(until, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" })}</span>
    {state !== "geldig" && !retired && <Status severity={WARRANTY_STATUS[state].severity} label={WARRANTY_STATUS[state].label} />}
  </span>;
}
