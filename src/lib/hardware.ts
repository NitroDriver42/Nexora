import type { Msg } from "@/lib/i18n";

export const HARDWARE_CATEGORIES = [
  { value: "laptop", label: "Laptop", componentType: "workstation" },
  { value: "desktop", label: "Desktop", componentType: "workstation" },
  { value: "server", label: "Server", componentType: "server" },
  { value: "virtual_machine", label: "Virtual Machine", componentType: "virtual_machine" },
  { value: "network_switch", label: "Netwerkswitch", componentType: "switch" },
  { value: "router", label: "Router", componentType: "router" },
  { value: "firewall", label: "Firewall", componentType: "firewall" },
  { value: "nas", label: "NAS / Storage", componentType: "storage" },
  { value: "access_point", label: "Access point", componentType: "access_point" },
  { value: "printer", label: "Printer", componentType: "other" },
  { value: "other", label: "Overige hardware", componentType: "other" },
] as const satisfies readonly { value: string; label: Msg; componentType: string }[];

export type HardwareCategory = (typeof HARDWARE_CATEGORIES)[number]["value"];

/** Herkomst van inventarisgegevens, in gewone taal. */
export function inventorySource(source: string): Msg {
  return source === "agent" ? "Agent" : source === "integration" ? "API" : source === "collector" ? "Netwerkdetectie" : source === "demo" ? "Demo (fictief)" : "Handmatig";
}
