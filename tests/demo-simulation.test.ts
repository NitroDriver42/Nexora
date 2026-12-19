import { describe, expect, it } from "vitest";
import {
  SCENARIOS, SCENARIO_KINDS, canTarget, controlInput, deviceClass, resetInput, scenarioInput, scenarioProgress, simulationError,
} from "@/lib/demo-simulation";
import { DEMO_POLL_MS, POLL_MS, nextDelay, parseLiveResponse } from "@/lib/live";

const ID = "0c6a2a36-9a43-4f19-9d1a-2a9b7a3f0e11";

describe("soort gedrag per apparaat (gelijk aan app.demo_class)", () => {
  it("deelt typen in", () => {
    expect(deviceClass("switch", "AMS-SW-001")).toBe("network");
    expect(deviceClass("load_balancer", "RDC-LB-001")).toBe("network");
    expect(deviceClass("api_gateway", "FRA-GW-001")).toBe("gateway");
    expect(deviceClass("kubernetes", "FRA-K8S-001")).toBe("kubernetes");
    expect(deviceClass("cloud_service", "Microsoft 365")).toBe("service");
    expect(deviceClass("other", "PRN-UTR-01")).toBe("printer");
    expect(deviceClass("other", "AMS-PRN-002")).toBe("printer");
    expect(deviceClass("other", "Iets anders")).toBe("other");
  });

  it("laat scenario's alleen op passende apparaten los", () => {
    expect(canTarget("database_slowdown", "database")).toBe(true);
    expect(canTarget("database_slowdown", "server")).toBe(false);
    expect(canTarget("kubernetes_workload", "kubernetes")).toBe(true);
    expect(canTarget("kubernetes_workload", "container")).toBe(false);
    expect(canTarget("device_offline", "printer")).toBe(true);
    expect(canTarget("storage_capacity", "ap")).toBe(false);
    // Elk scenario heeft minstens één soort doel.
    for (const kind of SCENARIO_KINDS) expect(SCENARIOS[kind].targets === "all" || SCENARIOS[kind].targets.length > 0).toBe(true);
  });
});

describe("invoer van de simulatie", () => {
  const valid = { kind: "cpu_load", component: ID, intensity: "2", duration: "15", startIn: "0", recovery: "gradual" };

  it("accepteert een geldig scenario en zet getallen om", () => {
    expect(scenarioInput.parse(valid)).toEqual({ kind: "cpu_load", component: ID, intensity: 2, duration: 15, startIn: 0, recovery: "gradual" });
  });

  it("weigert onbekende scenario's, grenzen en een ongeldig apparaat met een leesbare melding", () => {
    const issue = (input: object) => scenarioInput.safeParse({ ...valid, ...input }).error?.issues[0]?.message;
    expect(issue({ kind: "rm -rf" })).toBe("Kies een bekend scenario.");
    expect(issue({ intensity: "4" })).toBe("Kies een intensiteit: laag, middel of hoog.");
    expect(issue({ duration: "0" })).toBe("De duur ligt tussen 1 en 240 minuten.");
    expect(issue({ duration: "241" })).toBe("De duur ligt tussen 1 en 240 minuten.");
    expect(issue({ duration: "1.5" })).toBe("De duur ligt tussen 1 en 240 minuten.");
    expect(issue({ startIn: "1441" })).toBe("Een scenario start binnen 24 uur.");
    expect(issue({ component: "x" })).toBe("Kies een apparaat uit deze demo.");
    expect(issue({ recovery: "soms" })).toBe("Kies geleidelijk of direct herstel.");
  });

  it("kent alleen de vier bedieningen en drie snelheden", () => {
    expect(controlInput.safeParse({ action: "pause" }).success).toBe(true);
    expect(controlInput.safeParse({ action: "speed", speed: "fast" }).success).toBe(true);
    expect(controlInput.safeParse({ action: "speed", speed: "turbo" }).success).toBe(false);
    expect(controlInput.safeParse({ action: "drop" }).success).toBe(false);
  });

  it("zet de demo alleen terug na bevestiging", () => {
    expect(resetInput.safeParse({ scope: "all", confirm: "ja" }).success).toBe(true);
    expect(resetInput.safeParse({ scope: "all", confirm: "" }).success).toBe(false);
    expect(resetInput.safeParse({ scope: "productie", confirm: "ja" }).success).toBe(false);
  });

  it("geeft alleen eigen meldingen van de simulatiefuncties door", () => {
    expect(simulationError({ code: "22023", message: "Dit scenario werkt alleen op een database." })).toBe("Dit scenario werkt alleen op een database.");
    expect(simulationError({ code: "55P03", message: "De demo wordt nog opgebouwd; probeer het over een minuut opnieuw." })).not.toBeNull();
    expect(simulationError({ code: "42501", message: "permission denied for table x" })).toBeNull();
    expect(simulationError({ code: "XX000", message: "intern" })).toBeNull();
  });
});

describe("voortgang van een scenario", () => {
  const s = { starts_at: "2026-12-15T10:00:00Z", ends_at: "2026-12-15T11:00:00Z" };
  it("loopt van 0 tot 100", () => {
    expect(scenarioProgress(s, Date.parse("2026-12-15T09:00:00Z"))).toBe(0);
    expect(scenarioProgress(s, Date.parse("2026-12-15T10:30:00Z"))).toBe(50);
    expect(scenarioProgress(s, Date.parse("2026-12-15T12:00:00Z"))).toBe(100);
    expect(scenarioProgress({ starts_at: s.ends_at, ends_at: s.starts_at }, Date.parse("2026-12-15T10:30:00Z"))).toBe(0);
  });
});

describe("live bijwerken in de demo", () => {
  const state = { org: ID, alerts: 1, critical: 0, stamp: "x" };
  it("neemt een redelijke tussentijd over en negeert de rest", () => {
    expect(parseLiveResponse({ ...state, pollMs: DEMO_POLL_MS })).toEqual({ ...state, pollMs: DEMO_POLL_MS });
    expect(parseLiveResponse({ ...state, pollMs: 100 })).toEqual(state);
    expect(parseLiveResponse({ ...state, pollMs: 3_600_000 })).toEqual(state);
    expect(parseLiveResponse({ ...state, pollMs: "15000" })).toEqual(state);
  });
  it("wacht na fouten langer, ook vanaf de kortere demotijd", () => {
    expect(nextDelay(0, DEMO_POLL_MS)).toBe(DEMO_POLL_MS);
    expect(nextDelay(1, DEMO_POLL_MS)).toBe(2 * DEMO_POLL_MS);
    expect(nextDelay(0)).toBe(POLL_MS);
  });
});
