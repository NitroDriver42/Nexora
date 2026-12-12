import { HARDWARE_CATEGORIES, type HardwareCategory } from "@/lib/hardware";
import type { Msg } from "@/lib/i18n";

/**
 * Aansluitmethoden per soort apparaat (master prompt §8.1). Eerst de aanbevolen methode.
 * Een methode die nog niet bestaat, staat er eerlijk als niet beschikbaar bij.
 */
export type MethodKey = "agent" | "collector" | "api" | "manual";
export type Method = { key: MethodKey; title: Msg; text: Msg; available: boolean };

const METHODS: Record<MethodKey, Omit<Method, "key">> = {
  agent: { title: "Windows-agent", available: true, text: "Een klein programma op de computer zelf. Meldt elke minuut status en belasting, en elke dag hardware en software." },
  collector: { title: "Collector in het netwerk", available: true, text: "Een computer met de agent zoekt apparaten in de subnetten die je toestaat en leest ze uit via SNMP. Je bevestigt zelf wat in de inventaris komt; die apparaten worden daarna elke minuut gemeten." },
  api: { title: "Via de API", available: true, text: "Een systeem dat al meet, zoals een bestaande monitoringtool, stuurt de gegevens door." },
  manual: { title: "Handmatig", available: true, text: "Vul de gegevens zelf in. Er komt dan geen status of meting binnen." },
};
const WITH_AGENT: readonly HardwareCategory[] = ["laptop", "desktop", "server", "virtual_machine"];

export function connectMethods(category: HardwareCategory): Method[] {
  const keys: MethodKey[] = WITH_AGENT.includes(category) ? ["agent", "api", "manual"]
    : category === "other" ? ["manual", "api"] : ["collector", "api", "manual"];
  return keys.map((key) => ({ key, ...METHODS[key] }));
}

export function parseCategory(value: string | string[] | undefined): HardwareCategory {
  return HARDWARE_CATEGORIES.find((item) => item.value === value)?.value ?? "laptop";
}

const SIGNALS: Record<string, { label: Msg; advice: Msg }> = {
  serial: { label: "Zelfde serienummer", advice: "Waarschijnlijk hetzelfde apparaat, twee keer geregistreerd." },
  uuid: { label: "Zelfde systeem-UUID", advice: "Waarschijnlijk hetzelfde apparaat, of een gekloonde virtuele machine." },
  mac: { label: "Zelfde MAC-adres", advice: "Mogelijk hetzelfde apparaat, of een gedeelde dock of netwerkadapter." },
  hostname: { label: "Zelfde computernaam", advice: "Mogelijk hetzelfde apparaat; twee apparaten kunnen ook dezelfde naam hebben." },
  mismatch: { label: "Andere computernaam gemeld", advice: "Het apparaat heet anders dan in de inventaris. Controleer of het token op de juiste computer is gebruikt." },
};
/** Onbekende soorten tonen de soort zelf; vertaal het label daarom met t.loose. */
export const signalText = (kind: string): { label: string; advice: Msg } => SIGNALS[kind] ?? { label: kind, advice: "Controleer deze apparaten." };

/** De agent stuurt zijn sleutel alleen via https, behalve naar de eigen computer. */
export function agentAccepts(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}
