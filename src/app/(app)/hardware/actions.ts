"use server";

import { isIP } from "node:net";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/org";
import { flashError } from "@/lib/flash";
import { m, type Msg, type Vars } from "@/lib/i18n";
import { friendlyDbError } from "@/lib/validate";
import { logError } from "@/lib/log";
import { HARDWARE_CATEGORIES } from "@/lib/hardware";
import { canEdit } from "@/lib/types";

// Formulieracties tonen fouten via flashError (zie CLAUDE.md).
class InputError extends Error {
  constructor(message: Msg, readonly vars?: Vars) { super(message); }
}

function value(formData: FormData, key: string, maxLength: number): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (raw.length > maxLength) throw new InputError("Het veld {field} is te lang.", { field: key });
  return raw || null;
}

function numberValue(formData: FormData, key: string, max: number): number | null {
  const raw = value(formData, key, 30);
  if (!raw) return null;
  const result = Number(raw);
  if (!Number.isFinite(result) || result < 0 || result > max) {
    throw new InputError("Het veld {field} bevat geen geldige waarde.", { field: key });
  }
  return result;
}

async function editorRole(role: "admin" | "engineer" | "viewer") {
  if (!canEdit(role)) await flashError(m("Je hebt alleen leesrechten."));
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
    if (error instanceof InputError) return await flashError(error.message, error.vars);
    throw error;
  }
}

function refreshHardware(componentId?: string) {
  revalidatePath("/infrastructure");
  revalidatePath("/infrastructure/discovery");
  revalidatePath("/infrastructure/software");
  revalidatePath("/infrastructure/history");
  revalidatePath("/infrastructure/environment");
  revalidatePath("/dashboard");
  if (componentId) revalidatePath(`/infrastructure/environment/${componentId}`, "layout");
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
  if (typeof data !== "string") return await flashError(m("Hardware kon niet worden opgeslagen."));
  refreshHardware(data);
  redirect(`/infrastructure/environment/${data}/hardware`);
}

export async function updateManualHardware(formData: FormData) {
  const { supabase, orgId, role } = await getContext();
  await editorRole(role);
  const componentId = await readOrFlash(() => value(formData, "id", 36));
  if (!componentId) return await flashError(m("Apparaat-ID ontbreekt."));
  const { name, category, inventory } = await readOrFlash(() => readManualHardware(formData));
  const { data, error } = await supabase.rpc("update_manual_hardware", {
    p_org_id: orgId,
    p_component_id: componentId,
    p_name: name,
    p_category: category,
    p_inventory: inventory,
  });
  if (error) await flashError(dbMessage(error));
  if (data !== componentId) await flashError(m("De hardware kon niet worden bijgewerkt."));
  refreshHardware(componentId);
}
