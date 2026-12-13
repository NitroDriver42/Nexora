import { describe, expect, it } from "vitest";
import { HEALTH, canSetStatus, countHealth, dashboardSummary, parseHealth, statusField, toHealth, type Health } from "@/lib/health";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

const counts = (entry: Partial<Record<Health, number>>) => countHealth(Object.entries(entry).flatMap(([health, n]) => Array.from({ length: n }, () => ({ health: health as Health }))));

describe("status", () => {
  it("kent alleen bekende waarden; iets anders is niet gemeten", () => {
    expect(toHealth("online")).toBe("online");
    expect(toHealth(null)).toBe("unmeasured");
    expect(toHealth("active")).toBe("unmeasured");
    expect(toHealth("constructor")).toBe("unmeasured");
    expect(HEALTH.unmeasured.severity).not.toBe("ok");
  });
  it("oude links met status=active blijven werken", () => {
    expect(parseHealth("active")).toBe("online");
    expect(parseHealth("unknown")).toBe("unknown");
    expect(parseHealth("toString")).toBe("");
  });
  it("offline kies je in productie niet met de hand, in de demo wel", () => {
    expect(canSetStatus("production", "offline")).toBe(false);
    expect(canSetStatus("production", "active")).toBe(true);
    expect(canSetStatus("demo", "offline")).toBe(true);
    expect(canSetStatus("production", "toString")).toBe(false);
    expect(statusField("production", "offline")).toMatchObject({ label: "Gebruik", value: "active" });
    expect(statusField("demo", "offline").value).toBe("offline");
  });
});

describe("dashboardSummary", () => {
  it("zegt nooit 'alles in orde' over apparaten die niemand meet", () => {
    expect(dashboardSummary(counts({ unmeasured: 4 }), 0, 0, [], nl)).toMatchObject({ severity: "unknown", title: "Nog geen enkel apparaat wordt gemeten" });
    const some = dashboardSummary(counts({ online: 3, unmeasured: 2 }), 0, 0, [], nl);
    expect(some.title).toBe("Geen storingen gemeten");
    expect(some.text).toBe("Alle 3 gemeten apparaten zijn online. 2 apparaten worden niet gemeten.");
    expect(dashboardSummary(counts({ unmeasured: 4 }), 1, 2, [], nl)).toMatchObject({ title: "3 punten die aandacht vragen", text: "1 kritiek punt en 2 waarschuwingen bij risico's en bevindingen. 4 apparaten worden niet gemeten." });
    expect(dashboardSummary(counts({ offline: 1, online: 1 }), 0, 71, [], nl).text).toBe("Daarnaast 71 waarschuwingen bij risico's en bevindingen.");
  });
  it("alles gemeten en online", () => {
    expect(dashboardSummary(counts({ online: 3, maintenance: 1, retired: 2 }), 0, 0, [], nl)).toEqual({ severity: "ok", title: "Alles in orde", text: "Alle 3 gemeten apparaten zijn online; 1 in onderhoud." });
    expect(dashboardSummary(counts({ online: 1 }), 0, 0, [], nl).text).toBe("Het ene gemeten apparaat is online.");
  });
  it("offline gaat voor, met de plaats als die voor allemaal geldt", () => {
    expect(dashboardSummary(counts({ offline: 2, online: 1 }), 0, 0, ["Tilburg"], nl)).toMatchObject({ severity: "critical", title: "2 apparaten zijn offline", text: "Allemaal in Tilburg." });
    expect(dashboardSummary(counts({ offline: 1 }), 1, 0, ["Tilburg"], nl).text).toBe("Locatie: Tilburg. Daarnaast 1 kritiek punt bij risico's en bevindingen.");
    expect(dashboardSummary(counts({ offline: 2 }), 0, 0, ["A", "B"], nl).text).toBe("");
  });
  it("onbekend is geen goed nieuws", () => {
    expect(dashboardSummary(counts({ unknown: 1, online: 5 }), 0, 0, [], nl)).toMatchObject({ severity: "warning", title: "Van 1 apparaat is de status onbekend" });
    expect(dashboardSummary(counts({ unknown: 2 }), 0, 0, [], nl).title).toBe("Van 2 apparaten is de status onbekend");
  });
  it("niets te meten", () => {
    expect(dashboardSummary(counts({ retired: 2 }), 0, 0, [], nl).text).toBe("2 buiten gebruik.");
    expect(dashboardSummary(counts({ maintenance: 1, unmeasured: 1 }), 0, 0, [], nl).text).toBe("1 in onderhoud. 1 apparaat wordt niet gemeten.");
  });
});
