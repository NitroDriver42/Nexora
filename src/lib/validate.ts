import { isIP } from "node:net";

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

export const ALLOWED = {
  status: new Set(["active", "offline", "maintenance", "retired"]),
  criticality: new Set(["normal", "high", "critical"]),
  connectionKind: new Set(["physical", "logical"]),
  connectionType: new Set(["ethernet", "fiber", "wireless", "virtual", "storage", "api", "other"]),
  workloadKind: new Set(["application", "service", "container", "virtual_machine", "database", "process", "other"]),
  workloadStatus: new Set(["running", "stopped", "degraded", "registered", "unknown"]),
  riskPriority: new Set(["normal", "high", "critical"]),
  riskStatus: new Set(["open", "in_progress", "resolved", "accepted"]),
  memberRole: new Set(["viewer", "engineer", "admin"]),
};

export function friendlyDbError(error: { message?: string; code?: string }) {
  if (error.code === "P0001" && error.message) return error.message;
  if (error.code === "42501" || /row-level security/i.test(error.message ?? "")) return "Je hebt geen rechten voor deze actie.";
  if (error.code === "23505") return "Dit bestaat al: een naam of koppeling moet uniek zijn.";
  if (error.code === "23503") return "Het gekozen apparaat bestaat niet (meer) in deze organisatie.";
  if (/cidr|inet/i.test(error.message ?? "")) return "Het subnet is ongeldig.";
  if (/uuid/i.test(error.message ?? "")) return "Het gekozen id is ongeldig.";
  if (/ip address/i.test(error.message ?? "")) return "Het IP-adres is ongeldig.";
  if (/mac address/i.test(error.message ?? "")) return "Het MAC-adres is ongeldig.";
  return "Opslaan is niet gelukt. Probeer het opnieuw.";
}
