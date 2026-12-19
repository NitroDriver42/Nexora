"use server";

// Bediening van de simulatie (ADR 0027). Client-acties met een ActionResult (components/ActionForm.tsx).
// Alleen in de demo-omgeving: deze acties weigeren in productie, en de database weigert opnieuw (app.assert_demo_org),
// ook als iemand de functies rechtstreeks aanroept. Rollen controleert de database ook (beheerder of engineer).
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { canEdit } from "@/lib/types";
import { friendlyDbError, isUuid } from "@/lib/validate";
import type { ActionResult } from "@/app/(app)/actions";
import { controlInput, resetInput, scenarioInput, simulationError } from "@/lib/demo-simulation";
import { m } from "@/lib/i18n";

type Context = Awaited<ReturnType<typeof getContext>>;
const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const fail = (error: string): ActionResult => ({ ok: false, error });
const OK: ActionResult = { ok: true };

function failed(error: { message?: string; code?: string }): ActionResult {
  void logError("simulation.action_failed", error);
  return fail(simulationError(error) ?? friendlyDbError(error));
}

async function demoContext(need: "operator" | "admin"): Promise<Context | { error: string }> {
  try {
    const ctx = await getContext();
    if (ctx.environment !== "demo") return { error: m("De simulatie bestaat alleen in de demo-omgeving. Schakel naar Demo.") };
    if (need === "admin" && ctx.role !== "admin") return { error: m("Alleen beheerders zetten metingen of topologie terug.") };
    if (!canEdit(ctx.role)) return { error: m("Alleen beheerders en engineers bedienen de simulatie.") };
    return ctx;
  } catch {
    return { error: m("De actie kon niet worden uitgevoerd.") };
  }
}

export async function controlSimulation(form: FormData): Promise<ActionResult> {
  const parsed = controlInput.safeParse({ action: value(form, "action"), speed: value(form, "speed") || undefined });
  if (!parsed.success) return fail(m("Onbekende bediening van de simulatie."));
  const ctx = await demoContext("operator");
  if ("error" in ctx) return fail(ctx.error);
  const input = parsed.data;
  const { error } = await ctx.supabase.rpc("demo_control", { p_org: ctx.orgId, p_action: input.action, p_speed: input.action === "speed" ? input.speed : undefined });
  return error ? failed(error) : OK;
}

export async function startScenario(form: FormData): Promise<ActionResult> {
  const parsed = scenarioInput.safeParse({
    kind: value(form, "kind"), component: value(form, "component"), intensity: value(form, "intensity"),
    duration: value(form, "duration"), startIn: value(form, "start_in") || "0", recovery: value(form, "recovery") || "gradual",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? m("De actie kon niet worden uitgevoerd."));
  const ctx = await demoContext("operator");
  if ("error" in ctx) return fail(ctx.error);
  const s = parsed.data;
  const { error } = await ctx.supabase.rpc("demo_start_scenario", {
    p_org: ctx.orgId, p_kind: s.kind, p_component: s.component, p_intensity: s.intensity,
    p_duration_minutes: s.duration, p_start_in_minutes: s.startIn, p_recovery: s.recovery,
  });
  return error ? failed(error) : OK;
}

async function stop(id: string, rollback: boolean): Promise<ActionResult> {
  if (!isUuid(id)) return fail(m("Het gekozen id is ongeldig."));
  const ctx = await demoContext("operator");
  if ("error" in ctx) return fail(ctx.error);
  const { error } = await ctx.supabase.rpc("demo_stop_scenario", { p_org: ctx.orgId, p_scenario: id, p_rollback: rollback });
  return error ? failed(error) : OK;
}

/** Stoppen: de waarden bouwen geleidelijk af. */
export async function stopScenario(id: string): Promise<ActionResult> { return stop(id, false); }
/** Terugdraaien: meteen terug naar normaal. */
export async function rollbackScenario(id: string): Promise<ActionResult> { return stop(id, true); }

export async function resetDemo(form: FormData): Promise<ActionResult> {
  const parsed = resetInput.safeParse({ scope: value(form, "scope"), confirm: value(form, "confirm") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? m("Kies wat je wilt terugzetten."));
  const ctx = await demoContext(parsed.data.scope === "alerts" ? "operator" : "admin");
  if ("error" in ctx) return fail(ctx.error);
  const { error } = await ctx.supabase.rpc("demo_reset", { p_org: ctx.orgId, p_scope: parsed.data.scope });
  return error ? failed(error) : OK;
}
