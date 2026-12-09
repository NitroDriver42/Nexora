"use server";

// Client-acties: geven een resultaat terug en gooien niet. Een geheim komt precies één keer terug.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getContext } from "@/lib/org";
import { logError } from "@/lib/log";
import { friendlyDbError, isUuid } from "@/lib/validate";
import type { ActionResult } from "@/app/(app)/actions";

export type SecretResult = ActionResult & { token?: string; expiresAt?: string | null };

const PATH = "/integrations";

async function adminContext() {
  try {
    const ctx = await getContext();
    if (ctx.role !== "admin") return { error: "Alleen beheerders beheren sleutels en apparaatkoppelingen." } as const;
    if (ctx.environment !== "production") return { error: "In de demo-omgeving worden geen sleutels gemaakt. Schakel naar Productie." } as const;
    return ctx;
  } catch {
    return { error: "De actie kon niet worden uitgevoerd." } as const;
  }
}

function failed(error: { message?: string; code?: string }): ActionResult {
  void logError("integrations.action_failed", error);
  return { ok: false, error: friendlyDbError(error) };
}

const keySchema = z.object({
  name: z.string().trim().min(1, "Geef de sleutel een naam.").max(80, "Hoogstens 80 tekens."),
  validDays: z.union([z.literal(""), z.coerce.number().int().min(1).max(730)]),
});

export async function createIntegrationKey(name: string, validDays: string): Promise<SecretResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = keySchema.safeParse({ name, validDays });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ongeldige invoer." };
  const { data, error } = await ctx.supabase.rpc("create_integration_key", {
    p_org: ctx.orgId, p_name: parsed.data.name, p_valid_days: parsed.data.validDays === "" ? undefined : parsed.data.validDays,
  });
  if (error) return failed(error);
  revalidatePath(PATH);
  const result = data as { id: string; token: string; expires_at: string | null };
  return { ok: true, id: result.id, token: result.token, expiresAt: result.expires_at };
}

const MINUTES = new Set([15, 60, 1440]);

export async function createEnrollmentToken(componentId: string, minutes: number): Promise<SecretResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  if (!isUuid(componentId)) return { ok: false, error: "Kies een apparaat." };
  if (!MINUTES.has(minutes)) return { ok: false, error: "Kies een geldigheid." };
  const { data, error } = await ctx.supabase.rpc("create_enrollment_token", { p_org: ctx.orgId, p_component: componentId, p_valid_minutes: minutes });
  if (error) return failed(error);
  revalidatePath(PATH);
  const result = data as { id: string; token: string; expires_at: string };
  return { ok: true, id: result.id, token: result.token, expiresAt: result.expires_at };
}

type Revocable = "integration_key" | "enrollment_token" | "device_credential";
const REVOKE = {
  integration_key: "revoke_integration_key",
  enrollment_token: "revoke_enrollment_token",
  device_credential: "revoke_device_credential",
} as const;

export async function revoke(kind: Revocable, id: string): Promise<ActionResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  if (!Object.hasOwn(REVOKE, kind) || !isUuid(id)) return { ok: false, error: "Het gekozen id is ongeldig." };
  const { error } = await ctx.supabase.rpc(REVOKE[kind], { p_org: ctx.orgId, p_id: id });
  if (error) return failed(error);
  revalidatePath(PATH);
  return { ok: true };
}
