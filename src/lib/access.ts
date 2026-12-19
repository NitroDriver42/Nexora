/**
 * Toegang (Redesign 3.0, ADR 0030): rollen, wat elke rol mag, filters in de URL en de beschrijving van een wijziging
 * in de auditlog. Alleen weergave: de rechten zelf staan in de database (RLS en app.has_role).
 */
import { m, type Msg, type T } from "@/lib/i18n";
import type { Role } from "@/lib/types";
import { isUuid } from "@/lib/validate";

export const ACCESS_ROLES = ["admin", "engineer", "viewer"] as const satisfies readonly Role[];
const isRole = (value: string): value is Role => (ACCESS_ROLES as readonly string[]).includes(value);

export const ROLE_LABEL: Record<Role, Msg> = { admin: m("Beheerder"), engineer: m("Engineer"), viewer: m("Alleen lezen") };
export const ROLE_PLURAL: Record<Role, Msg> = { admin: m("Beheerders"), engineer: m("Engineers"), viewer: m("Alleen lezen") };
export const ROLE_SUMMARY: Record<Role, Msg> = {
  admin: m("Beheert leden, rollen en organisatie-instellingen, voert automatisering uit en beoordeelt voorstellen."),
  engineer: m("Bekijkt en wijzigt inventaris, topologie en risico's, en leest de auditlog."),
  viewer: m("Bekijkt de gegevens van de organisatie zonder iets te wijzigen."),
};

/** full: wijzigen of beheren; read: bekijken of gebruiken; none: geen toegang. Gelijk aan de RLS-regels (ADR 0001). */
export type Capability = { text: Msg; level: "full" | "read" | "none" };
const cap = (text: Msg, level: Capability["level"]): Capability => ({ text, level });
export const PERMISSIONS: ({ area: Msg } & Record<Role, Capability>)[] = [
  { area: m("Inventaris, topologie en risico's"), admin: cap(m("Bekijken en wijzigen"), "full"), engineer: cap(m("Bekijken en wijzigen"), "full"), viewer: cap(m("Alleen bekijken"), "read") },
  { area: m("Auditlog"), admin: cap(m("Bekijken"), "read"), engineer: cap(m("Bekijken"), "read"), viewer: cap(m("Geen toegang"), "none") },
  { area: m("Automatiseringsregels en voorstellen"), admin: cap(m("Bekijken, uitvoeren en beoordelen"), "full"), engineer: cap(m("Bekijken"), "read"), viewer: cap(m("Bekijken"), "read") },
  { area: m("Organisatie-instellingen en leden"), admin: cap(m("Beheren"), "full"), engineer: cap(m("Bekijken"), "read"), viewer: cap(m("Bekijken"), "read") },
  { area: m("AI-assistent"), admin: cap(m("Gebruiken"), "read"), engineer: cap(m("Gebruiken"), "read"), viewer: cap(m("Gebruiken"), "read") },
];

export type AccessParams = { q: string; role: Role | ""; lid: string };
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseAccessParams(raw: Record<string, string | string[] | undefined>): AccessParams {
  const role = one(raw.role), lid = one(raw.lid);
  return { q: one(raw.q).trim().slice(0, 100), role: isRole(role) ? role : "", lid: isUuid(lid) ? lid : "" };
}

export function accessHref(params: AccessParams, change: Partial<AccessParams> = {}) {
  const next = { ...params, ...change };
  const search = new URLSearchParams();
  if (next.q) search.set("q", next.q);
  if (next.role) search.set("role", next.role);
  if (next.lid) search.set("lid", next.lid);
  const query = search.toString();
  return query ? `/access?${query}` : "/access";
}

/** Twee letters voor het monogram: de eerste letters van de eerste twee woorden, of de eerste twee tekens. */
export function initials(label: string): string {
  const words = label.replace(/@.*$/, "").split(/[\s._-]+/).filter(Boolean);
  const text = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? label).slice(0, 2);
  return text.toUpperCase();
}

/** Een rij uit audit_log voor public.memberships (app.audit_trigger: old_data en new_data zijn de hele rij). */
export type MembershipAudit = { id: number; action: string; created_at: string; user_id: string | null; old_data: unknown; new_data: unknown };

const field = (data: unknown, key: string) => data && typeof data === "object" && key in data ? String((data as Record<string, unknown>)[key] ?? "") : "";
const roleName = (value: string, t: T) => isRole(value) ? t(ROLE_LABEL[value]).toLowerCase() : value;

/** Wat er gebeurde, in één zin. Onbekende leden (al verwijderd) heten "een voormalig lid". */
export function describeMembershipChange(row: MembershipAudit, names: Map<string, string>, t: T): { kind: "added" | "changed" | "removed"; text: string } {
  const subject = field(row.new_data, "user_id") || field(row.old_data, "user_id");
  const who = names.get(subject) ?? t("een voormalig lid");
  const before = field(row.old_data, "role"), after = field(row.new_data, "role");
  if (row.action === "INSERT") return { kind: "added", text: t("{who} toegevoegd als {role}", { who, role: roleName(after, t) }) };
  if (row.action === "DELETE") return { kind: "removed", text: t("{who} verwijderd (was {role})", { who, role: roleName(before, t) }) };
  if (before && after && before !== after) return { kind: "changed", text: t("{who}: {from} → {to}", { who, from: roleName(before, t), to: roleName(after, t) }) };
  return { kind: "changed", text: t("Lidmaatschap van {who} gewijzigd", { who }) };
}

/** Hoeveel hele uren een uitnodigingslink nog geldig is (0 of minder: verlopen), of null zonder tijdstip. */
export function inviteHoursLeft(invitedAt: string | null | undefined, validHours: number, now = Date.now()): number | null {
  if (!invitedAt) return null;
  const start = new Date(invitedAt).getTime();
  return Number.isFinite(start) ? Math.ceil((start + validHours * 3_600_000 - now) / 3_600_000) : null;
}
