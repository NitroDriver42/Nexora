"use server";

// Client-acties: geven altijd een resultaat terug en gooien niet (CLAUDE.md).
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/org";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n";
import { logError } from "@/lib/log";
import { allPages } from "@/lib/paged";
import { canEdit } from "@/lib/types";
import { friendlyDbError } from "@/lib/validate";
import { CSV_MAX_BYTES } from "@/lib/csv";
import { IMPORT_FIELDS, importPayload, planDeviceImport, type ExistingDevice, type ImportLocation, type ImportPlan, type PlanAction } from "@/lib/device-import";

export type PreviewRow = { row: number; name: string; action: PlanAction; details: string[] };
export type ImportPreview =
  | { ok: true; counts: Record<PlanAction, number>; ignored: string[]; rows: PreviewRow[] }
  | { ok: false; error: string };
export type ImportResult = { ok: true; created: number; updated: number } | { ok: false; error: string };

const EXISTING_COLUMNS = "id,name,type,ip_address,hostname,mac_address,location,location_id,os_or_version,vendor,model,criticality,owner_name,description";

/** Leest de huidige apparaten en locaties van de actieve organisatie en rekent het plan uit. */
async function plan(text: unknown, t: T): Promise<{ plan: ImportPlan; orgId: string; supabase: Awaited<ReturnType<typeof getContext>>["supabase"] }> {
  const ctx = await getContext();
  if (!canEdit(ctx.role)) return { plan: { ok: false, error: t("Je hebt alleen leesrechten.") }, orgId: ctx.orgId, supabase: ctx.supabase };
  if (typeof text !== "string" || text.length > CSV_MAX_BYTES) return { plan: { ok: false, error: t("Het bestand is te groot.") }, orgId: ctx.orgId, supabase: ctx.supabase };
  const [devices, locations] = await Promise.all([
    allPages((from, to) => ctx.supabase.from("components").select(EXISTING_COLUMNS).eq("org_id", ctx.orgId).order("id").range(from, to), 100_000),
    allPages((from, to) => ctx.supabase.from("locations").select("id,name").eq("org_id", ctx.orgId).order("id").range(from, to), 10_000),
  ]);
  for (const result of [devices, locations]) if (result.error) throw result.error;
  return {
    plan: planDeviceImport(text, devices.data as unknown as ExistingDevice[], locations.data as ImportLocation[], t),
    orgId: ctx.orgId, supabase: ctx.supabase,
  };
}

/** Stap 1: laat zien wat er zou gebeuren. Er wordt niets opgeslagen. */
export async function previewDeviceImport(text: string): Promise<ImportPreview> {
  const t = await getT();
  try {
    const { plan: result } = await plan(text, t);
    if (!result.ok) return result;
    const rows = result.rows.filter((row) => row.action !== "unchanged").map((row) => ({
      row: row.row, name: row.name, action: row.action,
      details: row.action === "error" ? row.errors : row.changes.map((field) => t(IMPORT_FIELDS[field].header)),
    }));
    return { ok: true, counts: result.counts, ignored: result.ignored, rows };
  } catch (error) {
    await logError("import.preview_failed", error);
    return { ok: false, error: t("Het bestand kon niet worden gecontroleerd. Probeer het opnieuw.") };
  }
}

/**
 * Stap 2: opslaan. Het plan wordt opnieuw uitgerekend op de gegevens van nu (het voorbeeld kan verouderd zijn)
 * en in één transactie uitgevoerd: alles of niets. Met fouten in het bestand gebeurt er niets.
 */
export async function applyDeviceImport(text: string): Promise<ImportResult> {
  const t = await getT();
  try {
    const { plan: result, orgId, supabase } = await plan(text, t);
    if (!result.ok) return result;
    if (result.counts.error) return { ok: false, error: t("Er staan fouten in het bestand. Er is niets opgeslagen.") };
    const rows = importPayload(result);
    if (!rows.length) return { ok: true, created: 0, updated: 0 };
    const saved = await supabase.rpc("import_components", { p_org: orgId, p_rows: rows });
    if (saved.error) {
      await logError("import.apply_failed", saved.error);
      return { ok: false, error: t.loose(friendlyDbError(saved.error)) };
    }
    for (const path of ["/dashboard", "/infrastructure/environment", "/topology", "/risks"]) revalidatePath(path);
    revalidatePath("/", "layout");
    const counts = saved.data as { created?: number; updated?: number } | null;
    return { ok: true, created: counts?.created ?? 0, updated: counts?.updated ?? 0 };
  } catch (error) {
    await logError("import.apply_failed", error);
    return { ok: false, error: t("De import is niet gelukt. Er is niets opgeslagen.") };
  }
}
