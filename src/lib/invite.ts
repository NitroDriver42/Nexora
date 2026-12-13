/**
 * Uitnodigen zonder openbare registratie (ADR 0023): regels zonder server of database, zodat ze te testen zijn.
 */
import { z } from "zod";
import { m, type Msg } from "@/lib/i18n";
import type { Database } from "@/lib/database.types";

/** Zo lang is een uitnodigingslink geldig; gelijk aan otp_expiry van Supabase Auth (config.toml, maximum 24 uur). */
export const INVITE_VALID_HOURS = 24;
/** Supabase accepteert wachtwoorden van 8 tekens of meer; bcrypt gebruikt er hoogstens 72 bytes. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

const emailSchema = z.email().max(254);

/** Een e-mailadres zoals NEXORA het opslaat en vergelijkt: zonder spaties, in kleine letters. Ongeldig: null. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return emailSchema.safeParse(email).success ? email : null;
}

/** De link die de beheerder doorgeeft. Het token staat in de query, niet in het pad: de pagina zelf verbruikt het niet. */
export function inviteLink(origin: string, tokenHash: string, type: InviteType = "invite"): string {
  const url = new URL("/welkom", origin);
  url.searchParams.set("token_hash", tokenHash);
  if (type !== "invite") url.searchParams.set("type", type);
  return url.toString();
}

/** invite: een nieuw account. recovery: een account dat al bevestigd is maar nooit is gebruikt (nieuwe link). */
export type InviteType = "invite" | "recovery";
export function parseInviteType(value: unknown): InviteType {
  return value === "recovery" ? "recovery" : "invite";
}

/** Een token uit de link: alleen tekens die Supabase gebruikt, en niet absurd lang. */
export function validTokenHash(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(value);
}

export function inviteExpiresAt(now = Date.now()): string {
  return new Date(now + INVITE_VALID_HOURS * 3_600_000).toISOString();
}

type GeneratedAccount = Database["public"]["Functions"]["org_member_accounts"]["Returns"][number];
/** Een rij van org_member_accounts. De gegenereerde types maken functiekolommen nooit null; naam en tijden kunnen dat wel zijn. */
export type MemberAccount = Omit<GeneratedAccount, "full_name" | "invited_at" | "last_sign_in_at"> & { full_name: string | null; invited_at: string | null; last_sign_in_at: string | null };
export function memberAccounts(rows: GeneratedAccount[] | null): MemberAccount[] {
  return (rows ?? []) as MemberAccount[];
}

export type MemberStatus = "active" | "invited";
/** Actief zodra iemand een keer heeft ingelogd; daarvoor staat de uitnodiging nog open. */
export function memberStatus(account: { last_sign_in_at: string | null }): MemberStatus {
  return account.last_sign_in_at ? "active" : "invited";
}

/** Wat er mis is met een nieuw wachtwoord, of null als het goed is. */
export function passwordProblem(password: string, repeat: string): Msg | null {
  if (password.length < PASSWORD_MIN) return m("Kies een wachtwoord van minimaal 8 tekens.");
  if (new TextEncoder().encode(password).length > PASSWORD_MAX) return m("Kies een wachtwoord van hoogstens 72 tekens.");
  if (password !== repeat) return m("De twee wachtwoorden zijn niet gelijk.");
  return null;
}
