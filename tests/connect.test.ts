import { describe, expect, it } from "vitest";
import { agentAccepts, connectMethods, parseCategory, signalText } from "@/lib/connect";
import { HARDWARE_CATEGORIES, inventorySource } from "@/lib/hardware";

describe("aansluitmethoden", () => {
  it.each(["laptop", "desktop", "server", "virtual_machine"] as const)("biedt voor %s eerst de agent", (category) => {
    expect(connectMethods(category)[0]).toMatchObject({ key: "agent", available: true });
  });
  it("biedt voor netwerkapparatuur geen agent maar de collector", () => {
    const methods = connectMethods("network_switch");
    expect(methods.map((m) => m.key)).not.toContain("agent");
    expect(methods[0]).toMatchObject({ key: "collector", available: true });
  });
  it("heeft voor elke categorie een methode die nu werkt", () => {
    for (const { value } of HARDWARE_CATEGORIES) expect(connectMethods(value).some((m) => m.available)).toBe(true);
  });
  it("valt bij een onbekende categorie terug op laptop", () => {
    expect(parseCategory("raket")).toBe("laptop");
    expect(parseCategory(["server", "nas"])).toBe("laptop");
    expect(parseCategory("nas")).toBe("nas");
  });
  it("kent een tekst voor elk signaal en breekt niet op een nieuw soort", () => {
    for (const kind of ["serial", "uuid", "mac", "hostname", "mismatch"]) expect(signalText(kind).label).not.toBe(kind);
    expect(signalText("nieuw").label).toBe("nieuw");
  });
  it.each([["https://nexora.example.nl", true], ["http://localhost:3000", true], ["http://127.0.0.1:3000", true], ["http://[::1]:3000", true], ["http://192.168.1.5:3000", false], ["onzin", false]])("agentAccepts(%s) is %s", (origin, expected) => {
    expect(agentAccepts(origin)).toBe(expected);
  });
  it("benoemt de herkomst", () => {
    expect(["agent", "integration", "collector", "demo", "manual"].map(inventorySource)).toEqual(["Agent", "API", "Netwerkdetectie", "Demo (fictief)", "Handmatig"]);
  });
});
