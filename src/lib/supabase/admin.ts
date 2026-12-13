import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { AppSupabaseClient } from "./server";

/**
 * Client met de beheersleutel van Supabase (service-role), alleen op de server (ADR 0023).
 * Deze client omzeilt RLS. Gebruik hem uitsluitend voor Auth-beheer: een account aanmaken als uitnodiging,
 * een nieuwe link maken of een nooit gebruikt account verwijderen. Doe dat pas nadat de database de rol van
 * de aanroeper heeft gecontroleerd. De sleutel heeft geen NEXT_PUBLIC_-voorvoegsel; Next.js neemt hem daardoor
 * nooit op in code voor de browser. Zonder sleutel: null, en de aanroeper meldt dat uitnodigen niet is ingesteld.
 */
export function createAdminClient(): AppSupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return null;
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as AppSupabaseClient;
}
