"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getContextOrNull } from "@/lib/org";
import { LEGACY_ENVIRONMENT_COOKIE, ORG_COOKIE, type Environment } from "@/lib/environment";
import { friendlyDbError } from "@/lib/validate";
import { logError } from "@/lib/log";
import type { ActionResult } from "./actions";
import { m } from "@/lib/i18n";

/**
 * Wisselt tussen de productie-organisatie en haar demo-omgeving (ADR 0001).
 * Bestaat de demo nog niet, dan maakt een beheerder hem hier aan (met demodata).
 */
export async function switchEnvironment(target: Environment): Promise<ActionResult> {
  if (target !== "demo" && target !== "production") return { ok: false, error: m("Kies Demo of Productie.") };
  const ctx = await getContextOrNull();
  if (!ctx?.productionOrg) return { ok: false, error: m("Je bent niet ingelogd of hebt nog geen organisatie.") };

  let orgId = ctx.productionOrg.id;
  if (target === "demo") {
    const existing = await ctx.supabase.from("organizations").select("id").eq("parent_id", ctx.productionOrg.id).maybeSingle();
    if (existing.error) {
      await logError("environment.demo_lookup_failed", existing.error);
      return { ok: false, error: friendlyDbError(existing.error) };
    }
    if (existing.data) {
      orgId = existing.data.id;
    } else if (ctx.role === "admin") {
      const created = await ctx.supabase.rpc("create_demo_organization", { p_org: ctx.productionOrg.id });
      if (created.error || !created.data) {
        if (created.error) await logError("environment.demo_create_failed", created.error);
        return { ok: false, error: created.error ? friendlyDbError(created.error) : m("De demo-omgeving kon niet worden aangemaakt.") };
      }
      orgId = created.data;
    } else {
      return { ok: false, error: m("Er is nog geen demo-omgeving. Vraag een beheerder om die aan te maken.") };
    }
  }

  const store = await cookies();
  store.set(ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  store.delete(LEGACY_ENVIRONMENT_COOKIE);
  revalidatePath("/", "layout");
  return { ok: true, id: orgId };
}
