// Opruimen van Auth-accounts (ADR 0023). Bewust geen "use server": deze functie mag nooit vanuit de browser aanroepbaar zijn.
import { createAdminClient } from "@/lib/supabase/admin";
import { logError } from "@/lib/log";

/**
 * Na het intrekken van een lidmaatschap: een account dat nooit is gebruikt en nergens anders lid is, verdwijnt ook.
 * Zo blijft er na een ingetrokken uitnodiging geen los account achter. Een gebruikt account blijft altijd bestaan.
 */
export async function removeUnusedAccount(userId: string): Promise<void> {
  const admin = createAdminClient();
  if (!admin) return;
  const user = await admin.auth.admin.getUserById(userId);
  if (user.error || !user.data.user || user.data.user.last_sign_in_at) return;
  const others = await admin.from("memberships").select("org_id", { count: "exact", head: true }).eq("user_id", userId);
  if (others.error || (others.count ?? 0) > 0) return;
  const removed = await admin.auth.admin.deleteUser(userId);
  if (removed.error) await logError("access.unused_account_delete_failed", removed.error);
}
