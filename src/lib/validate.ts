import { isIP } from "node:net";
import { Constants } from "@/lib/database.types";
import { m } from "@/lib/i18n";

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function validIp(value: string | null | undefined) {
  return !value?.trim() || isIP(value.trim()) !== 0;
}

export function validMac(value: string | null | undefined) {
  if (!value?.trim()) return true;
  return /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(value.trim()) || /^([0-9A-Fa-f]{2}-){5}[0-9A-Fa-f]{2}$/.test(value.trim());
}

export function validCidr(value: string | null | undefined) {
  if (!value?.trim()) return true;
  const [address, prefix, ...extra] = value.trim().split("/");
  if (!address || prefix === undefined || extra.length) return false;
  if (!/^\d+$/.test(prefix)) return false;
  const family = isIP(address);
  const bits = Number(prefix);
  return (family === 4 && bits <= 32) || (family === 6 && bits <= 128);
}

/** Een vaste set toegestane waarden; `has` vernauwt een string naar het juiste literal-type. */
export type AllowedSet<T extends string> = { readonly values: readonly T[]; has(value: string): value is T };
export function allowedSet<T extends string>(values: readonly T[]): AllowedSet<T> {
  const set = new Set<string>(values);
  return { values, has: (value: string): value is T => set.has(value) };
}

const DB = Constants.public.Enums;
export const ALLOWED = {
  componentType: allowedSet(DB.component_type),
  status: allowedSet(DB.component_status),
  criticality: allowedSet(DB.criticality),
  connectionKind: allowedSet(["physical", "logical"] as const),
  connectionType: allowedSet(["ethernet", "fiber", "wireless", "virtual", "storage", "api", "other"] as const),
  workloadKind: allowedSet(["application", "service", "container", "virtual_machine", "database", "process", "other"] as const),
  workloadStatus: allowedSet(["running", "stopped", "degraded", "registered", "unknown"] as const),
  riskPriority: allowedSet(DB.risk_priority),
  riskStatus: allowedSet(DB.risk_status),
  memberRole: allowedSet(DB.member_role),
};

export function friendlyDbError(error: { message?: string; code?: string }) {
  if (error.code === "P0001" && error.message) return error.message;
  if (error.code === "42501" || /row-level security/i.test(error.message ?? "")) return m("Je hebt geen rechten voor deze actie.");
  if (error.code === "23505") return m("Dit bestaat al: een naam of koppeling moet uniek zijn.");
  if (error.code === "23503") return m("Het gekozen apparaat bestaat niet (meer) in deze organisatie.");
  if (/cidr|inet/i.test(error.message ?? "")) return m("Het subnet is ongeldig.");
  if (/uuid/i.test(error.message ?? "")) return m("Het gekozen id is ongeldig.");
  if (/ip address/i.test(error.message ?? "")) return m("Het IP-adres is ongeldig.");
  if (/mac address/i.test(error.message ?? "")) return m("Het MAC-adres is ongeldig.");
  return m("Opslaan is niet gelukt. Probeer het opnieuw.");
}
