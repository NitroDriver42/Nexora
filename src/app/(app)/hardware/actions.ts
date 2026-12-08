"use server";

import { isIP } from "node:net";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext } from "@/lib/org";
import { HARDWARE_CATEGORIES, parseHardwareInventory } from "@/lib/hardware";
import { canEdit } from "@/lib/types";

function value(formData: FormData, key: string, maxLength: number): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (raw.length > maxLength) throw new Error(`${key} is te lang.`);
  return raw || null;
}

function numberValue(formData: FormData, key: string, max: number): number | null {
  const raw = value(formData, key, 30);
  if (!raw) return null;
  const result = Number(raw);
  if (!Number.isFinite(result) || result < 0 || result > max) {
    throw new Error(`${key} bevat geen geldige waarde.`);
  }
  return result;
}

function editorRole(role: "admin" | "engineer" | "viewer") {
  if (!canEdit(role)) throw new Error("Je hebt alleen leesrechten.");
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
  if (!name) throw new Error("Geef een naam voor het apparaat op.");
  const category = HARDWARE_CATEGORIES.find((item) => item.value === value(formData, "category", 40))?.value;
  if (!category) {
    throw new Error("Kies een geldige hardwarecategorie.");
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
    throw new Error("Het beheer-IP-adres is ongeldig.");
  }
  if (macAddress && !/^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(macAddress)) {
    throw new Error("Het MAC-adres is ongeldig.");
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
  editorRole(role);
  const { name, category, inventory } = readManualHardware(formData);
  const { data, error } = await supabase.rpc("create_manual_hardware", {
    p_org_id: orgId,
    p_name: name,
    p_category: category,
    p_inventory: inventory,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== "string") throw new Error("Hardware kon niet worden opgeslagen.");
  refreshHardware(data);
  redirect(`/infrastructure/hardware/${data}`);
}

export async function updateManualHardware(formData: FormData) {
  const { supabase, orgId, role } = await getContext();
  editorRole(role);
  const componentId = value(formData, "id", 36);
  if (!componentId) throw new Error("Apparaat-ID ontbreekt.");
  const { name, category, inventory } = readManualHardware(formData);
  const { data, error } = await supabase.rpc("update_manual_hardware", {
    p_org_id: orgId,
    p_component_id: componentId,
    p_name: name,
    p_category: category,
    p_inventory: inventory,
  });
  if (error) throw new Error(error.message);
  if (data !== componentId) throw new Error("De hardware kon niet worden bijgewerkt.");
  refreshHardware(componentId);
}

export async function saveDetectedHardware(input: unknown): Promise<string> {
  const { supabase, orgId, role } = await getContext();
  editorRole(role);
  const inventory = parseHardwareInventory(input);
  const { agentId, agentVersion, category, software, ...hardware } = inventory;
  const { data, error } = await supabase.rpc("save_agent_hardware", {
    p_org_id: orgId,
    p_agent_uid: agentId,
    p_agent_version: agentVersion,
    p_category: category,
    p_inventory: hardware,
    p_software: software,
  });
  if (error) throw new Error(error.message);
  if (typeof data !== "string") throw new Error("De hardware-inventaris kon niet worden opgeslagen.");
  refreshHardware(data);
  return data;
}

export async function deactivateHardwareAgent(formData: FormData) {
  const { supabase, orgId, role } = await getContext();
  editorRole(role);
  const agentId = value(formData, "agent_id", 36);
  if (!agentId) throw new Error("Agent-ID ontbreekt.");
  const { error } = await supabase.rpc("deactivate_hardware_agent", {
    p_org_id: orgId,
    p_agent_id: agentId,
  });
  if (error) throw new Error(error.message);
  refreshHardware();
}

export async function activateHardwareAgent(formData: FormData) {
  const { supabase, orgId, role } = await getContext();
  editorRole(role);
  const agentId = value(formData, "agent_id", 36);
  if (!agentId) throw new Error("Agent-ID ontbreekt.");
  const { error } = await supabase.rpc("activate_hardware_agent", {
    p_org_id: orgId,
    p_agent_id: agentId,
  });
  if (error) throw new Error(error.message);
  refreshHardware();
}
