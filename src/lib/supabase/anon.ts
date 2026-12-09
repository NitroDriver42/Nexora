import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { AppSupabaseClient } from "@/lib/supabase/server";

/**
 * Cliënt zonder sessie voor de publieke API (/api/v1). Rechten komen alleen van de anon-rol;
 * de databasefuncties controleren het token zelf. Bewust geen service-role-sleutel (ADR 0012).
 */
export function createAnonClient(): AppSupabaseClient {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as AppSupabaseClient;
}
