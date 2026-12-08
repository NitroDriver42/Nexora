import { describe, expect, it } from "vitest";
import { parseHardwareInventory } from "../src/lib/hardware";

const validPayload = () => ({
  agentId: "123e4567-e89b-42d3-a456-426614174000",
  agentVersion: "1.0.0",
  category: "laptop",
  system: { hostname: "TEST-LAPTOP" },
  processor: {},
  memory: {},
  storage: [],
  volumes: [],
  network: [],
  gpu: [],
  software: [],
  warnings: [],
});

describe("parseHardwareInventory", () => {
  it("accepts a bounded Windows inventory and normalizes optional fields", () => {
    const inventory = parseHardwareInventory(validPayload());
    expect(inventory.system.hostname).toBe("TEST-LAPTOP");
    expect(inventory.system.serialNumber).toBeNull();
    expect(inventory.category).toBe("laptop");
  });

  it("rejects malformed agent identifiers and incomplete machine data", () => {
    expect(() => parseHardwareInventory({ ...validPayload(), agentId: "not-an-id" })).toThrow("agent-ID");
    expect(() => parseHardwareInventory({ ...validPayload(), system: {} })).toThrow("Computernaam");
  });

  it("rejects oversized inventory collections", () => {
    expect(() => parseHardwareInventory({
      ...validPayload(),
      software: Array.from({ length: 2001 }, () => ({ name: "Test" })),
    })).toThrow("Geïnstalleerde software");
  });
});
