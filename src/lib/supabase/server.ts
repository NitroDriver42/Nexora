import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { SESSION_COOKIE_OPTIONS } from "./cookies";

export type AppSupabaseClient = SupabaseClient<Database>;

export async function createClient(): Promise<AppSupabaseClient> {
  const store = await cookies();
  // @supabase/ssr 0.6 geeft zijn generics in een oudere volgorde door aan supabase-js 2.119;
  // daarom typeren we het resultaat hier expliciet (zie docs/BACKLOG.md: ssr-upgrade).
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* server component: middleware ververst de sessie */ }
      },
    },
  });
  return client as unknown as AppSupabaseClient;
}
