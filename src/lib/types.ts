export type Role = "admin" | "engineer" | "viewer";
export const canEdit = (r: Role) => r !== "viewer";

export type Component = {
  id: string; org_id: string; name: string; type: string; os_or_version: string | null;
  criticality: "normal" | "high" | "critical"; owner_name: string | null; status: string;
  is_outdated: boolean; cert_expires_on: string | null; pos_x: number | null; pos_y: number | null; is_demo: boolean;
  hostname: string | null; ip_address: string | null; mac_address: string | null; location: string | null;
  description: string | null; vendor: string | null; model: string | null; collector_monitoring?: boolean;
};
export type Dep = { id: string; component_id: string; depends_on_id: string };
export type TopologyConnection = {
  id: string; source_component_id: string; target_component_id: string; kind: "physical" | "logical";
  connection_type: string; source_interface: string | null; target_interface: string | null;
  label: string | null; vlan: string | null; subnet: string | null; status: string;
};
export type Workload = {
  id: string; component_id: string; kind: string; name: string; version: string | null;
  status: string; description: string | null; source: "manual" | "integration" | "demo"; last_verified_at: string | null;
};
export type MetricSample = {
  id: string; component_id: string; metric: string; value: number; unit: string | null;
  source: "manual" | "integration" | "demo"; recorded_at: string;
};
export type MonitoringEvent = {
  id: string; component_id: string | null; event_type: string; severity: string;
  message: string; source: "manual" | "integration" | "demo"; created_at: string;
};
export type AutomationRule = {
  id: string; org_id: string; name: string; trigger_key: string; action_key: string;
  params: Record<string, unknown>; requires_approval: boolean; enabled: boolean; created_at: string;
};
export type AutomationTask = {
  id: string; org_id: string; rule_id: string; component_id: string; action_key: string;
  title: string; detail: string; payload: Record<string, unknown>; status: "pending" | "applied" | "rejected";
  decided_by: string | null; decided_at: string | null; created_at: string;
};
export type Risk = { id: string; component_id: string | null; title: string; description: string | null; priority: string; status: string; recommendation: string | null };
export type Finding = { component_id: string; rule_key: string; priority: string; title: string; description: string; recommendation: string };
export type AuditRow = { id: number; user_id: string | null; action: string; table_name: string; created_at: string; new_data: Record<string, unknown> | null; old_data: Record<string, unknown> | null };

export function sourceLabel(source: "manual" | "integration" | "demo") {
  if (source === "integration") return "Integratie";
  if (source === "demo") return "Demodata";
  return "Handmatig geregistreerd";
}

export const TYPES: Record<string, string> = {
  application: "Applicatie", server: "Server", database: "Database", cloud_service: "Cloudservice",
  firewall: "Firewall", network: "Netwerk", router: "Router", switch: "Switch", access_point: "Access point",
  storage: "Opslag", workstation: "Werkstation", virtual_machine: "Virtuele machine", container: "Container", other: "Overig",
};
export const CRIT: Record<string, string> = { normal: "Normaal", high: "Hoog", critical: "Kritiek" };
export const STATUS: Record<string, string> = { active: "Online", offline: "Offline", maintenance: "Onderhoud", retired: "Buiten gebruik" };
export const CONNECTION_TYPES: Record<string, string> = {
  ethernet: "Ethernet", fiber: "Glasvezel", wireless: "Draadloos", virtual: "Virtueel", storage: "Storage", api: "API", other: "Overig",
};
export const CONNECTION_STATUS: Record<string, string> = { active: "Actief", degraded: "Verstoord", offline: "Verbroken" };
export const WORKLOAD_TYPES: Record<string, string> = {
  application: "Applicatie", service: "Service", container: "Container", virtual_machine: "Virtuele machine", database: "Database", process: "Proces", other: "Overig",
};
export const AUTOMATION_STATUS: Record<AutomationTask["status"], string> = { pending: "Wacht op goedkeuring", applied: "Uitgevoerd", rejected: "Afgewezen" };
export const AUTOMATION_ACTIONS: Record<string, string> = {
  assign_owner: "Eigenaar toewijzen", prepare_upgrade: "Upgrade voorbereiden", renew_certificate: "Certificaat opvolgen",
  investigate_redundancy: "Redundantie onderzoeken", accept_discovered: "Nieuw apparaat opnemen",
};
export const RISK_STATUS: Record<string, string> = { open: "Open", in_progress: "In behandeling", resolved: "Opgelost", accepted: "Geaccepteerd" };
export const PRIO_ORDER: Record<string, number> = { critical: 0, high: 1, normal: 2 };
export const tone = (p: string) => (p === "critical" ? "tag-da" : p === "high" ? "tag-wa" : "");
