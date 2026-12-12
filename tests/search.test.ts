import { describe, expect, it } from "vitest";
import { localHits, normaliseQuery, toSearchHits } from "@/lib/search";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

describe("globaal zoeken", () => {
  it("vraagt pas iets aan de database bij twee tekens en begrenst de lengte", () => {
    expect(normaliseQuery(" a ")).toBe("");
    expect(normaliseQuery(" ab ")).toBe("ab");
    expect(normaliseQuery("x".repeat(300))).toHaveLength(100);
  });
  it("zet rijen om naar resultaten met de reden van de treffer", () => {
    expect(toSearchHits([
      { kind: "device", id: "1", title: "SW-01", subtitle: "switch", hit: "MAC 02:00" },
      { kind: "device", id: "2", title: "SRV", subtitle: "server", hit: "naam" },
      { kind: "software", id: null, title: "A & B", subtitle: null, hit: "1" },
      { kind: "onzin", id: null, title: "x", subtitle: null, hit: null },
    ], nl)).toEqual([
      { group: "Apparaten", title: "SW-01", detail: "Switch · MAC 02:00", href: "/infrastructure/environment/1" },
      { group: "Apparaten", title: "SRV", detail: "Server", href: "/infrastructure/environment/2" },
      { group: "Software", title: "A & B", detail: "op 1 apparaat", href: "/infrastructure/software?q=A%20%26%20B" },
    ]);
  });
  it("toont alleen acties die bij de rol horen", () => {
    const titles = (q: string, role: "admin" | "engineer" | "viewer") => localHits(q, role, nl).map((hit) => hit.title);
    expect(titles("", "viewer")).toEqual(["Offline apparaten bekijken"]);
    expect(titles("", "engineer")).toContain("Apparaat registreren");
    expect(titles("sleutel", "engineer")).toEqual(["Integraties"]);
    expect(titles("sleutel", "admin")).toEqual(["API-sleutel maken", "Integraties"]);
    expect(titles("zzz", "admin")).toEqual([]);
  });
});
