import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Testgebruikers zonder openbare registratie (ADR 0023). Het account wordt met de beheersleutel aangemaakt, zoals
 * een uitnodiging dat doet; daarna logt de test in met de gewone anon-sleutel, zodat alle RPC's onder RLS lopen.
 */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** Zonder deze drie kan geen enkele e2e-test met de database praten. */
export const hasSupabaseEnv = Boolean(supabaseUrl && anonKey && serviceKey);
export const MISSING_ENV = "Supabase-omgevingsvariabelen ontbreken (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY)";

export function adminClient(): SupabaseClient {
  if (!supabaseUrl || !serviceKey) throw new Error(MISSING_ENV);
  return createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function createTestUser(email: string, password: string): Promise<SupabaseClient> {
  if (!supabaseUrl || !anonKey) throw new Error(MISSING_ENV);
  const created = await adminClient().auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const signIn = await supabase.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return supabase;
}
