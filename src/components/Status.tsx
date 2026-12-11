import Icon, { type IconName } from "@/components/Icon";
import { CONNECTION_STATUS, CRIT, STATUS } from "@/lib/types";

/** Vijf vaste ernstniveaus (docs/DESIGN.md §7): kleur, icoon én woord, nooit alleen kleur. */
export type Severity = "ok" | "warning" | "critical" | "unknown" | "info";
const ICON: Record<Severity, IconName> = { ok: "ok", warning: "warning", critical: "critical", unknown: "unknown", info: "info" };
export const SEVERITY_LABEL: Record<Severity, string> = { ok: "Normaal", warning: "Waarschuwing", critical: "Kritiek", unknown: "Onbekend", info: "Informatie" };

export function componentSeverity(status: string): Severity {
  return status === "active" ? "ok" : status === "offline" ? "critical" : status === "maintenance" ? "info" : "unknown";
}
export function prioritySeverity(priority: string): Severity {
  return priority === "critical" ? "critical" : priority === "high" ? "warning" : "info";
}
export function eventSeverity(severity: string): Severity {
  return severity === "critical" ? "critical" : severity === "warning" ? "warning" : "info";
}

/**
 * Toont een status. Zonder zichtbaar label (`label={null}`) krijgt het icoon een tekst voor schermlezers.
 */
export default function Status({ severity, label }: { severity: Severity; label?: string | null }) {
  const text = label === undefined ? SEVERITY_LABEL[severity] : label;
  return <span className={`status status-${severity}`}><Icon name={ICON[severity]} className="icon status-icon" />{text ? <span>{text}</span> : <span className="sr-only">{SEVERITY_LABEL[severity]}</span>}</span>;
}

export function ComponentStatus({ status }: { status: string }) {
  return <Status severity={componentSeverity(status)} label={STATUS[status] ?? status} />;
}
export function ConnectionStatus({ status }: { status: string }) {
  return <Status severity={status === "active" ? "ok" : status === "degraded" ? "warning" : status === "offline" ? "critical" : "unknown"} label={CONNECTION_STATUS[status] ?? status} />;
}
export function PriorityStatus({ priority }: { priority: string }) {
  return <Status severity={prioritySeverity(priority)} label={CRIT[priority] ?? priority} />;
}
