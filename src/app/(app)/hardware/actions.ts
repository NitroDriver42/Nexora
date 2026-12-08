"use server";

import { isIP } from "node:net";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/org";
import { flashError } from "@/lib/flash";
import { friendlyDbError } from "@/lib/validate";
import { logError } from "@/lib/log";
import { HARDWARE_CATEGORIES, parseHardwareInventory } from "@/lib/hardware";
import { canEdit } from "@/lib/types";
import type { ActionResult } from "../actions";

// Formulieracties tonen fouten via flashError; saveDetectedHardware wordt door de client
// aangeroepen en geeft een ActionResult terug (zie CLAUDE.md).
class InputError extends Error {}

function value(formData: FormData, key: string, maxLength: number): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (raw.length > maxLength) throw new InputError(`${key} is te lang.`);
  return raw || null;
}

function numberValue(formData: FormData, key: string, max: number): number | null {
  const raw = value(formData, key, 30);
  if (!raw) return null;
  const result = Number(raw);
  if (!Number.isFinite(result) || result < 0 || result > max) {
    throw new InputError(`${key} bevat geen geldige waarde.`);
  }
  return result;
}

async function editorRole(role: "admin" | "engineer" | "viewer") {
  if (!canEdit(role)) await flashError("Je hebt alleen leesrechten.");
}

function dbMessage(error: { message?: string; code?: string }) {
  void logError("db.hardware_action_failed", error);
  return friendlyDbError(error);
}

/** Leest formuliervelden; invoerfouten worden als melding getoond, andere fouten niet gemaskeerd. */
async function readOrFlash<T>(read: () => T): Promise<T> {
  try {
    return read();
  } catch (error) {
    if (error instanceof InputError) return await flashError(error.message);
    throw error;
  }
}

function refreshHardware(componentId?: string) {
  revalidatePath("/hardware");
  revalidatePath("/infrastructure");
  revalidatePath("/infrastructure/hardware");
  revalidatePath("/infrastructure/discovery");
  revalidatePath("/infrastructure/software");
  revalidatePath("/infrastructure/history");
  revalidatePath("/components");
  revalidatePath("/infrastructure/environment");
  revalidatePath("/dashboard");
  if (componentId) revalidatePath(`/hardware/${componentId}`);
  if (componentId) revalidatePath(`/infrastructure/hardware/${componentId}`);
}

function readManualHardware(formData: FormData) {
  const name = value(formData, "name", 120);
  if (!name) throw new InputError("Geef een naam voor het apparaat op.");
  const category = HARDWARE_CATEGORIES.find((item) => item.value === value(formData, "category", 40))?.value;
  if (!category) {
    throw new InputError("Kies een geldige hardwarecategorie.");
  }

  const hostname = value(formData, "hostname", 120);
  const manufacturer = value(formData, "manufacturer", 200);
  const model = value(formData, "model", 200);
  const serialNumber = value(formData, "serialNumber", 200);
  const uuid = value(formData, "uuid", 100);
  const operatingSystem = value(formData, "operatingSystem", 200);
  const osVersion = value(formData, "osVersion", 100);
  const biosVersion = value(formData, "biosVersion", 200);
  const firmwareVersion = value(formData, "firmwareVersion", 200);
  const managementIpAddress = value(formData, "managementIpAddress", 45);
  const macAddress = value(formData, "macAddress", 40);
  if (managementIpAddress && !isIP(managementIpAddress)) {
    throw new InputError("Het beheer-IP-adres is ongeldig.");
  }
  if (macAddress && !/^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(macAddress)) {
    throw new InputError("Het MAC-adres is ongeldig.");
  }
  const processorModel = value(formData, "processorModel", 300);
  const processorCores = numberValue(formData, "processorCores", 4096);
  const memoryGb = numberValue(formData, "memoryGb", 2048);
  const storageGb = numberValue(formData, "storageGb", 100000);
  const notes = value(formData, "notes", 2000);
  const ipAddresses = managementIpAddress ? [managementIpAddress] : [];
  const inventory = {
    system: {
      hostname, manufacturer, model, serialNumber, uuid, operatingSystem, osVersion,
      biosVersion, firmwareVersion, managementIpAddress, notes,
    },
    processor: {
      manufacturer: null, model: processorModel,
      physicalCores: processorCores, logicalProcessors: processorCores,
      maxClockMhz: null, architecture: null,
    },
    memory: {
      totalBytes: memoryGb === null ? null : memoryGb * 1024 ** 3,
      availableBytes: null, type: null, speedMhz: null, slotsUsed: null, slotsTotal: null,
    },
    storage: storageGb === null ? [] : [{
      manufacturer: null, model: null, mediaType: null, sizeBytes: storageGb * 1024 ** 3,
    }],
    volumes: [],
    network: ipAddresses.length || macAddress ? [{
      name: null, description: null, adapterType: null, macAddress,
      ipAddresses, connected: null, speedBps: null,
    }] : [],
    gpu: [],
    warnings: [],
  };
  return { name, category, inventory };
}

export async function createManualHardware(formData: FormData) {
  const { supabase, orgId, role } = await getContext();
  await editorRole(role);
  const { name, category, inventory } = await readOrFlash(() => readManualHardware(formData));
  const { data, error } = await supabase.rpc("create_manual_hardware", {
    p_org_id: orgId,
    p_name: name,
    p_category: category,
    p_inventory: inventory,
  });
  if (error) await flashError(dbMessage(error));
  if (typeof data !== "string") return await flashError("Hardware kon niet worden opgeslagen.");
  refreshHardware(data);
  redirect(`/infrastructure/hardware/${data}`);
}

export async function updateManualHardware(formData: FormData) {
  const { supabase, orgId, role } = await getContext();
  await editorRole(role);
  const componentId = await readOrFlash(() => value(formData, "id", 36));
  if (!componentId) return await flashError("Apparaat-ID ontbreekt.");
  const { name, category, inventory } = await readOrFlash(() => readManualHardware(formData));
  const { data, error } = await supabase.rpc("update_manual_hardware", {
    p_org_id: orgId,
    p_component_id: componentId,
    p_name: name,
    p_category: category,
    p_inventory: inventory,
  });
  if (error) await flashError(dbMessage(error));
  if (data !== componentId) await flashError("De hardware kon niet worden bijgewerkt.");
  refreshHardware(componentId);
}

export async function saveDetectedHardware(input: unknown): Promise<ActionResult> {
  // Buiten de try: getContext() kan naar /login doorsturen; die redirect mag niet worden opgevangen.
  const { supabase, orgId, role } = await getContext();
  if (!canEdit(role)) return { ok: false, error: "Je hebt alleen leesrechten." };
  try {
    let inventory: ReturnType<typeof parseHardwareInventory>;
    try {
      inventory = parseHardwareInventory(input);
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "De scan bevat ongeldige gegevens." };
    }
    const { agentId, agentVersion, category, software, ...hardware } = inventory;
    const { data, error } = await supabase.rpc("save_agent_hardware", {
      p_org_id: orgId,
      p_agent_uid: agentId,
      p_agent_version: agentVersion,
      p_category: category,
      p_inventory: hardware,
      p_software: software,
    });
    if (error) return { ok: false, error: dbMessage(error) };
    if (typeof data !== "string") return { ok: false, error: "De hardware-inventaris kon niet worden opgeslagen." };
    refreshHardware(data);
    return { ok: true, id: data };
  } catch (error) {
    await logError("hardware.agent_scan_save_failed", error);
    return { ok: false, error: "De hardware-inventaris kon niet worden opgeslagen." };
  }
}

async function setAgentEnabled(formData: FormData, enabled: boolean) {
  const { supabase, orgId, role } = await getContext();
  await editorRole(role);
  const agentId = await readOrFlash(() => value(formData, "agent_id", 36));
  if (!agentId) return await flashError("Agent-ID ontbreekt.");
  const { error } = await supabase.rpc(enabled ? "activate_hardware_agent" : "deactivate_hardware_agent", {
    p_org_id: orgId,
    p_agent_id: agentId,
  });
  if (error) await flashError(dbMessage(error));
  refreshHardware();
}

export async function deactivateHardwareAgent(formData: FormData) {
  await setAgentEnabled(formData, false);
}

export async function activateHardwareAgent(formData: FormData) {
  await setAgentEnabled(formData, true);
}
