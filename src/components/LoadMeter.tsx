import type { T } from "@/lib/i18n";

/** Kleur van een belasting: oranje vanaf 80 %, rood vanaf 90 %. */
export const loadTone = (value: number) => (value >= 90 ? "var(--da)" : value >= 80 ? "var(--wa)" : "var(--chart-1)");

/**
 * Een smalle meter: de waarde als balk tot 100 %, met het getal ernaast. Zonder waarde een streepje.
 * `label` (CPU, MEM) staat in mono vóór de balk; de kleur is nooit de enige aanwijzing, het getal staat er altijd.
 */
export default function LoadMeter({ value, t, label, compact = false }: { value: number | undefined; t: T; label?: string; compact?: boolean }) {
  if (value === undefined) return <span className={`meter${compact ? " is-compact" : ""}`}>{label && <span className="meter-label">{label}</span>}<span className="text-mu">—</span></span>;
  return <span className={`meter${compact ? " is-compact" : ""}`}>
    {label && <span className="meter-label">{label}</span>}
    <span className="meter-track" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: loadTone(value) }} /></span>
    <span className="mono">{t.num(value, { maximumFractionDigits: value >= 10 ? 0 : 1 })}%</span>
  </span>;
}
