"use server";

// Acties voor alerts, regels, onderhoud en meldingsvoorkeuren. Alle acties zijn client-acties met een
// ActionResult (CLAUDE.md): de formulieren (components/ActionForm.tsx) tonen de fout en laden na succes
// de pagina opnieuw. Daarom geen revalidatePath of flashError hier; zie docs/adr/0013.
// De database controleert rollen opnieuw (RPC's en RLS); deze controles geven alleen een nette melding.
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { canEdit } from "@/lib/types";
import { ALLOWED, friendlyDbError, isUuid } from "@/lib/validate";
import type { Enums, TablesInsert } from "@/lib/database.types";
import type { ActionResult } from "@/app/(app)/actions";
import { SNOOZE_MINUTES, isRuleType, parseThreshold, ruleSettingsSchema, windowSchema } from "@/lib/alerts";
import { m, type T } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Context = Awaited<ReturnType<typeof getContext>>;

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const fail = (error: string): ActionResult => ({ ok: false, error });
const OK: ActionResult = { ok: true };

function failed(error: { message?: string; code?: string }): ActionResult {
  void logError("alerts.action_failed", error);
  return fail(friendlyDbError(error));
}

/** Context met rolcontrole; bij geen recht of een fout een nette melding in plaats van een exception. */
async function context(need: "member" | "editor" | "admin"): Promise<Context | { error: string }> {
  try {
    const ctx = await getContext();
    if (need === "admin" && ctx.role !== "admin") return { error: m("Alleen beheerders wijzigen alertregels en meldingsbeleid.") };
    if (need === "editor" && !canEdit(ctx.role)) return { error: m("Je hebt alleen leesrechten.") };
    return ctx;
  } catch {
    return { error: m("De actie kon niet worden uitgevoerd.") };
  }
}

// Alerts -----------------------------------------------------------------------------------------

async function alertAction(id: string, run: (ctx: Context) => PromiseLike<{ error: { message?: string; code?: string } | null }>): Promise<ActionResult> {
  const ctx = await context("editor");
  if ("error" in ctx) return fail(ctx.error);
  if (!isUuid(id)) return fail(m("Het gekozen id is ongeldig."));
  const { error } = await run(ctx);
  return error ? failed(error) : OK;
}

const note = (form: FormData) => value(form, "note").slice(0, 500) || undefined;

export async function acknowledgeAlert(form: FormData): Promise<ActionResult> {
  const id = value(form, "id");
  return alertAction(id, ({ supabase, orgId }) => supabase.rpc("acknowledge_alert", { p_org: orgId, p_alert: id, p_note: note(form) }));
}

export async function acknowledgeFromList(id: string): Promise<ActionResult> {
  return alertAction(id, ({ supabase, orgId }) => supabase.rpc("acknowledge_alert", { p_org: orgId, p_alert: id }));
}

export async function snoozeAlert(form: FormData): Promise<ActionResult> {
  const id = value(form, "id");
  const minutes = Number(value(form, "minutes"));
  if (!SNOOZE_MINUTES.has(minutes)) return fail(m("Kies hoe lang de snooze duurt."));
  return alertAction(id, ({ supabase, orgId }) => supabase.rpc("snooze_alert", { p_org: orgId, p_alert: id, p_minutes: minutes }));
}

export async function resolveAlert(form: FormData): Promise<ActionResult> {
  const id = value(form, "id");
  return alertAction(id, ({ supabase, orgId }) => supabase.rpc("resolve_alert", { p_org: orgId, p_alert: id, p_note: note(form) }));
}

// Regels -----------------------------------------------------------------------------------------

type Scope = { scope_type: "all" | "component_type" | "location"; scope_component_type: Enums<"component_type"> | null; scope_location_id: string | null };
type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Scope uit één keuzelijst: "all", "type:server" of "location:<uuid>". */
function parseScope(raw: string): Parsed<Scope> {
  if (!raw || raw === "all") return { ok: true, value: { scope_type: "all", scope_component_type: null, scope_location_id: null } };
  const [kind, ref = ""] = raw.split(":");
  if (kind === "type" && ALLOWED.componentType.has(ref)) return { ok: true, value: { scope_type: "component_type", scope_component_type: ref, scope_location_id: null } };
  if (kind === "location" && isUuid(ref)) return { ok: true, value: { scope_type: "location", scope_component_type: null, scope_location_id: ref } };
  return { ok: false, error: m("Kies voor welke apparaten de regel geldt.") };
}

function parseRule(form: FormData, type: string, t: T) {
  if (!isRuleType(type)) return { ok: false, error: m("Kies een regeltype.") } as const;
  const parsed = ruleSettingsSchema.safeParse({
    name: value(form, "name"), severity: value(form, "severity"), duration: value(form, "duration") || "0", enabled: form.get("enabled") === "on",
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? m("Ongeldige invoer.") } as const;
  const threshold = parseThreshold(type, value(form, "threshold"), t);
  if (!threshold.ok) return threshold;
  const scope = parseScope(value(form, "scope"));
  if (!scope.ok) return scope;
  return { ok: true, value: { name: parsed.data.name, severity: parsed.data.severity, duration_minutes: parsed.data.duration, enabled: parsed.data.enabled, threshold: threshold.value, ...scope.value } } as const;
}

export async function createRule(form: FormData): Promise<ActionResult> {
  const ctx = await context("admin");
  if ("error" in ctx) return fail(ctx.error);
  const type = value(form, "rule_type");
  const rule = parseRule(form, type, await getT());
  if (!rule.ok) return fail(rule.error);
  const { error } = await ctx.supabase.from("alert_rules").insert({ org_id: ctx.orgId, rule_type: type, ...rule.value, enabled: true });
  return error ? failed(error) : OK;
}

export async function updateRule(form: FormData): Promise<ActionResult> {
  const ctx = await context("admin");
  if ("error" in ctx) return fail(ctx.error);
  const id = value(form, "id");
  if (!isUuid(id)) return fail(m("Het gekozen id is ongeldig."));
  const { data: current, error: loadError } = await ctx.supabase.from("alert_rules").select("rule_type").eq("id", id).eq("org_id", ctx.orgId).maybeSingle();
  if (loadError) return failed(loadError);
  if (!current) return fail(m("Deze regel bestaat niet (meer)."));
  const rule = parseRule(form, current.rule_type, await getT());
  if (!rule.ok) return fail(rule.error);
  const { error } = await ctx.supabase.from("alert_rules").update(rule.value).eq("id", id).eq("org_id", ctx.orgId);
  return error ? failed(error) : OK;
}

export async function deleteRule(id: string): Promise<ActionResult> {
  const ctx = await context("admin");
  if ("error" in ctx) return fail(ctx.error);
  if (!isUuid(id)) return fail(m("Het gekozen id is ongeldig."));
  const { error } = await ctx.supabase.from("alert_rules").delete().eq("id", id).eq("org_id", ctx.orgId);
  return error ? failed(error) : OK;
}

// Onderhoud --------------------------------------------------------------------------------------

type Target = Pick<TablesInsert<"maintenance_windows">, "scope_type" | "component_id" | "component_type" | "location_id">;
type Schedule = Pick<TablesInsert<"maintenance_windows">, "recurrence" | "starts_at" | "ends_at" | "start_time" | "duration_minutes" | "weekdays">;

function parseTarget(raw: string): Target | null {
  const [kind, ref = ""] = raw.split(":");
  return kind === "component" && isUuid(ref) ? { scope_type: "component", component_id: ref }
    : kind === "type" && ALLOWED.componentType.has(ref) ? { scope_type: "component_type", component_type: ref }
    : kind === "location" && isUuid(ref) ? { scope_type: "location", location_id: ref }
    : null;
}

export async function createWindow(form: FormData): Promise<ActionResult> {
  const ctx = await context("editor");
  if ("error" in ctx) return fail(ctx.error);
  const name = value(form, "name");
  if (!name || name.length > 120) return fail(m("Geef het onderhoud een naam (hoogstens 120 tekens)."));
  const scope = parseTarget(value(form, "target"));
  if (!scope) return fail(m("Kies een apparaat, type of locatie."));
  const parsed = windowSchema.safeParse({
    recurrence: value(form, "recurrence"), starts: value(form, "starts"), ends: value(form, "ends"),
    startTime: value(form, "start_time"), duration: value(form, "duration"), weekdays: form.getAll("weekdays").map(String),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? m("Ongeldige invoer."));
  const w = parsed.data;
  const until = value(form, "until");
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return fail(m("De einddatum is ongeldig."));
  const row: Schedule = w.recurrence === "once"
    ? { recurrence: "once", starts_at: w.starts, ends_at: w.ends }
    : {
        recurrence: w.recurrence, starts_at: new Date().toISOString(), start_time: w.startTime, duration_minutes: w.duration,
        weekdays: w.recurrence === "weekly" ? [...new Set(w.weekdays)].sort() : null,
        // "Tot en met" een datum: de reeks stopt aan het eind van die dag (lokale tijd).
        ends_at: until ? `${until} 23:59:59 Europe/Amsterdam` : null,
      };
  const { error } = await ctx.supabase.from("maintenance_windows").insert({ org_id: ctx.orgId, name, note: value(form, "note").slice(0, 500) || null, ...scope, ...row });
  return error ? failed(error) : OK;
}

export async function deleteWindow(id: string): Promise<ActionResult> {
  const ctx = await context("editor");
  if ("error" in ctx) return fail(ctx.error);
  if (!isUuid(id)) return fail(m("Het gekozen id is ongeldig."));
  const { error } = await ctx.supabase.from("maintenance_windows").delete().eq("id", id).eq("org_id", ctx.orgId);
  return error ? failed(error) : OK;
}

// Meldingen: per gebruiker (altijd in de productie-organisatie) en per organisatie ------------------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function savePreferences(form: FormData): Promise<ActionResult> {
  const ctx = await context("member");
  if ("error" in ctx) return fail(ctx.error);
  const { supabase, user, productionOrg } = ctx;
  const severity = value(form, "min_severity");
  if (severity !== "warning" && severity !== "critical") return fail(m("Kies vanaf welke ernst je meldingen wilt."));
  const quiet = form.get("quiet") === "on";
  const start = value(form, "quiet_start"), end = value(form, "quiet_end");
  if (quiet && (!TIME.test(start) || !TIME.test(end) || start === end)) return fail(m("Kies een begin- en eindtijd voor de stille uren die verschillen."));
  // Geen upsert: die zou ook org_id en kanaal bijwerken, en daarop bestaat bewust geen updaterecht.
  const settings = { enabled: form.get("enabled") === "on", min_severity: severity, quiet_start: quiet ? start : null, quiet_end: quiet ? end : null };
  const updated = await supabase.from("notification_preferences").update(settings)
    .eq("user_id", user.id).eq("org_id", productionOrg.id).eq("channel", "email").select("user_id");
  if (updated.error) return failed(updated.error);
  if (updated.data?.length) return OK;
  const { error } = await supabase.from("notification_preferences").insert({ org_id: productionOrg.id, channel: "email", ...settings });
  return error ? failed(error) : OK;
}

export async function savePolicy(form: FormData): Promise<ActionResult> {
  const ctx = await context("member");
  if ("error" in ctx) return fail(ctx.error);
  const { supabase, productionOrg, role } = ctx;
  // Beheerder van de huidige organisatie; RLS op notification_policies controleert het voor de productie-organisatie.
  if (role !== "admin") return fail(m("Alleen beheerders wijzigen het meldingsbeleid."));
  const severity = value(form, "min_severity");
  if (severity !== "warning" && severity !== "critical") return fail(m("Kies een minimale ernst."));
  const settings = { enabled: form.get("enabled") === "on", min_severity: severity };
  const updated = await supabase.from("notification_policies").update(settings).eq("org_id", productionOrg.id).select("org_id");
  if (updated.error) return failed(updated.error);
  if (updated.data?.length) return OK;
  const { error } = await supabase.from("notification_policies").insert({ org_id: productionOrg.id, ...settings });
  return error ? failed(error) : OK;
}
