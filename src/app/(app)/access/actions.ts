"use server";

// Leden uitnodigen (ADR 0023). Client-acties: ze geven een resultaat terug met de link die de beheerder één keer ziet.
// Volgorde bij elke actie: eerst de rol in de database (RLS en app.has_role), pas daarna de beheersleutel voor Auth.
// Geen revalidatePath: dat liet de client-router hangen (R11, ADR 0013). Het formulier herlaadt de pagina zelf.
import { getContext } from "@/lib/org";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicOrigin } from "@/lib/origin";
import { inviteExpiresAt, inviteLink, memberAccounts, normalizeEmail, type InviteType } from "@/lib/invite";
import { ALLOWED, friendlyDbError, isUuid } from "@/lib/validate";
import { logError } from "@/lib/log";
import { m } from "@/lib/i18n";
import type { Database } from "@/lib/database.types";

type Role = Database["public"]["Enums"]["member_role"];
export type InviteResult = { ok: boolean; error?: string; email?: string; link?: string; expiresAt?: string; added?: boolean };

const FAILED = m("De actie kon niet worden uitgevoerd.");
const NOT_CONFIGURED = m("Uitnodigen is nog niet ingesteld: SUPABASE_SERVICE_ROLE_KEY ontbreekt op de server.");

async function adminContext() {
  try {
    const ctx = await getContext();
    if (ctx.role !== "admin") return { ok: false, error: m("Alleen beheerders mogen deze actie uitvoeren.") } satisfies InviteResult;
    return ctx;
  } catch {
    return { ok: false, error: FAILED } satisfies InviteResult;
  }
}

/** Uitnodigingslink voor een bestaand Auth-account; een al bevestigd (maar nooit gebruikt) account krijgt een herstellink. */
async function linkFor(email: string, confirmed: boolean): Promise<{ hashedToken: string; type: InviteType } | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const type: InviteType = confirmed ? "recovery" : "invite";
  const { data, error } = await admin.auth.admin.generateLink({ type, email });
  if (error || !data.properties?.hashed_token) { await logError("access.invite_link_failed", error, { type }); return null; }
  return { hashedToken: data.properties.hashed_token, type };
}

export async function inviteMember(input: { email: string; role: string; name: string }): Promise<InviteResult> {
  const ctx = await adminContext();
  if ("ok" in ctx) return ctx;
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, error: m("Voer een geldig e-mailadres in.") };
  if (!ALLOWED.memberRole.has(input.role)) return { ok: false, error: m("De gekozen rol is ongeldig.") };
  const role = input.role as Role;
  const name = String(input.name ?? "").trim().slice(0, 120);
  const org = ctx.productionOrg.id;

  // 1. Bestaat het account al, dan alleen lid maken: geen tweede account. De database controleert de beheerder.
  const existing = await ctx.supabase.rpc("add_member_by_email", { p_org: org, p_email: email, p_role: role });
  if (!existing.error) return { ok: true, added: true, email };
  if (existing.error.code === "23505") return { ok: false, error: m("Dit account is al lid van de organisatie. Wijzig de rol in de ledenlijst.") };
  if (existing.error.code !== "P0002") { await logError("access.add_member_failed", existing.error); return { ok: false, error: friendlyDbError(existing.error) }; }

  // 2. Nog geen account: Supabase maakt het aan als uitnodiging en geeft het token voor de link terug.
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: NOT_CONFIGURED };
  const created = await admin.auth.admin.generateLink({ type: "invite", email, options: { data: name ? { full_name: name } : {} } });
  if (created.error || !created.data.user || !created.data.properties?.hashed_token) {
    await logError("access.invite_failed", created.error);
    return { ok: false, error: m("De uitnodiging kon niet worden gemaakt. Probeer het opnieuw.") };
  }

  // 3. Lid maken met de gekozen rol. Lukt dat niet, dan het net gemaakte account weer weghalen: geen los account.
  const member = await ctx.supabase.rpc("add_member_by_email", { p_org: org, p_email: email, p_role: role });
  if (member.error) {
    await logError("access.invite_member_failed", member.error);
    const removed = await admin.auth.admin.deleteUser(created.data.user.id);
    if (removed.error) await logError("access.invite_cleanup_failed", removed.error);
    return { ok: false, error: friendlyDbError(member.error) };
  }
  return { ok: true, email, link: inviteLink(await publicOrigin(), created.data.properties.hashed_token), expiresAt: inviteExpiresAt() };
}

/** Nieuwe link voor iemand die nog nooit heeft ingelogd (de vorige is verlopen of kwijt). */
export async function newInviteLink(userId: string): Promise<InviteResult> {
  const ctx = await adminContext();
  if ("ok" in ctx) return ctx;
  if (!isUuid(userId)) return { ok: false, error: m("Het gekozen account is ongeldig.") };
  // Alleen leden van de eigen organisatie; de functie weigert als de aanroeper geen beheerder is.
  const { data, error } = await ctx.supabase.rpc("org_member_accounts", { p_org: ctx.productionOrg.id });
  if (error) { await logError("access.members_load_failed", error); return { ok: false, error: friendlyDbError(error) }; }
  const account = memberAccounts(data).find((row) => row.user_id === userId);
  if (!account?.email) return { ok: false, error: m("Lid niet gevonden of je hebt geen rechten om de rol te wijzigen.") };
  if (account.last_sign_in_at) return { ok: false, error: m("Dit account is al in gebruik. De persoon logt in met het eigen wachtwoord.") };
  const admin = createAdminClient();
  if (!admin) return { ok: false, error: NOT_CONFIGURED };
  const user = await admin.auth.admin.getUserById(userId);
  if (user.error || !user.data.user) { await logError("access.invite_user_failed", user.error); return { ok: false, error: FAILED }; }
  const link = await linkFor(account.email, Boolean(user.data.user.email_confirmed_at));
  if (!link) return { ok: false, error: m("De uitnodiging kon niet worden gemaakt. Probeer het opnieuw.") };
  return { ok: true, email: account.email, link: inviteLink(await publicOrigin(), link.hashedToken, link.type), expiresAt: inviteExpiresAt() };
}
