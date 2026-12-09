import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";
import { ORG_COOKIE, pickActiveOrg, type Environment } from "@/lib/environment";

export type Org = { id: string; name: string; settings: Record<string, unknown>; kind: "production" | "demo"; parent_id: string | null };

const ORG_COLUMNS = "id, name, settings, kind, parent_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toOrg(row: { id: string; name: string; settings: unknown; kind: string; parent_id: string | null }): Org {
  return {
    id: row.id, name: row.name, parent_id: row.parent_id,
    kind: row.kind === "demo" ? "demo" : "production",
    settings: row.settings && typeof row.settings === "object" && !Array.isArray(row.settings) ? (row.settings as Record<string, unknown>) : {},
  };
}

/**
 * Huidige gebruiker, actieve organisatie (productie of haar demo-omgeving) en rol.
 * De rol komt altijd van het lidmaatschap van de productie-organisatie (ADR 0001).
 */
export const getContextOrNull = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("memberships")
    .select(`role, org_id, organizations(${ORG_COLUMNS})`)
    .eq("user_id", user.id)
    .order("created_at");
  if (error) throw new Error("Je lidmaatschappen konden niet worden geladen.");
  const memberships = (data ?? []).flatMap((m) => (m.organizations ? [{ role: m.role as Role, org: toOrg(m.organizations) }] : []));
  const empty = { supabase, user, org: null, orgId: null, role: null, productionOrg: null, environment: "production" as Environment };
  if (!memberships.length) return empty;

  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const memberIds = memberships.map((m) => m.org.id);
  let sandbox: Org | null = null;
  if (wanted && UUID.test(wanted) && !memberIds.includes(wanted)) {
    // RLS laat alleen de demo-omgeving van een eigen organisatie zien.
    const { data: row } = await supabase.from("organizations").select(ORG_COLUMNS).eq("id", wanted).eq("kind", "demo").maybeSingle();
    sandbox = row ? toOrg(row) : null;
  }
  const choice = pickActiveOrg(memberIds, wanted, sandbox);
  const base = memberships.find((m) => m.org.id === choice?.baseId) ?? memberships[0];
  const org = sandbox && choice?.activeId === sandbox.id ? sandbox : base.org;
  return {
    supabase, user, org, orgId: org.id, role: base.role, productionOrg: base.org,
    environment: (org.kind === "demo" ? "demo" : "production") as Environment,
  };
});

export async function getContext() {
  const ctx = await getContextOrNull();
  if (!ctx) redirect("/login");
  if (!ctx.org || !ctx.productionOrg) redirect("/onboarding");
  return { supabase: ctx.supabase, user: ctx.user, org: ctx.org, orgId: ctx.org.id, role: ctx.role!, productionOrg: ctx.productionOrg, environment: ctx.environment };
}

/** Demo of productie, afgeleid van de actieve organisatie. */
export async function getEnvironment(): Promise<Environment> {
  const ctx = await getContextOrNull();
  return ctx?.environment ?? "production";
}
