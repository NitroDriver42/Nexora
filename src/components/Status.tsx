"use client";

import Icon, { type IconName } from "@/components/Icon";
import { useT } from "@/components/I18nProvider";
import type { Msg } from "@/lib/i18n";
import type { Severity } from "@/lib/severity";
import { HEALTH, type Health } from "@/lib/health";
import { CONNECTION_STATUS, CRIT } from "@/lib/types";
import { prioritySeverity } from "@/lib/severity";

/** Vijf vaste ernstniveaus (docs/DESIGN.md §7): kleur, icoon én woord, nooit alleen kleur. */
export type { Severity };
const ICON: Record<Severity, IconName> = { ok: "ok", warning: "warning", critical: "critical", unknown: "unknown", info: "info" };
const SEVERITY_LABEL: Record<Severity, Msg> = { ok: "Normaal", warning: "Waarschuwing", critical: "Kritiek", unknown: "Onbekend", info: "Informatie" };


/**
 * Toont een status. Zonder zichtbaar label (`label={null}`) krijgt het icoon een tekst voor schermlezers.
 * Een meegegeven label is al vertaald of is een sleutel; onbekende tekst blijft staan (t.loose).
 */
export default function Status({ severity, label }: { severity: Severity; label?: string | null }) {
  const t = useT();
  const text = label === undefined ? t(SEVERITY_LABEL[severity]) : label === null ? null : t.loose(label);
  return <span className={`status status-${severity}`}><Icon name={ICON[severity]} className="icon status-icon" />{text ? <span>{text}</span> : <span className="sr-only">{t(SEVERITY_LABEL[severity])}</span>}</span>;
}

/** De ene status van een apparaat, uit device_overview (ADR 0017). */
export function HealthStatus({ health }: { health: Health }) {
  return <Status severity={HEALTH[health].severity} label={HEALTH[health].label} />;
}
export function ConnectionStatus({ status }: { status: string }) {
  return <Status severity={status === "active" ? "ok" : status === "degraded" ? "warning" : status === "offline" ? "critical" : "unknown"} label={CONNECTION_STATUS[status] ?? status} />;
}
export function PriorityStatus({ priority }: { priority: string }) {
  return <Status severity={prioritySeverity(priority)} label={CRIT[priority] ?? priority} />;
}
