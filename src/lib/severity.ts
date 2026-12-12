/** Vijf vaste ernstniveaus (docs/DESIGN.md §7). Los van het Status-component, zodat servercomponenten ze kunnen gebruiken. */
export type Severity = "ok" | "warning" | "critical" | "unknown" | "info";

export function prioritySeverity(priority: string): Severity {
  return priority === "critical" ? "critical" : priority === "high" ? "warning" : "info";
}
export function eventSeverity(severity: string): Severity {
  return severity === "critical" ? "critical" : severity === "warning" ? "warning" : "info";
}
