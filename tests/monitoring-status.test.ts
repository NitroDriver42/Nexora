import { describe, expect, it } from "vitest";
import { monitoringView, relativeTime } from "@/lib/monitoring-status";

const state = (s: string) => ({ state: s, last_seen_at: "2026-12-09T10:00:00Z", interval_s: 60, state_since: "2026-12-09T09:00:00Z" });

describe("monitoringView", () => {
  it("toont eerlijk dat er geen monitoring is", () => expect(monitoringView("active", null)).toMatchObject({ key: "none", label: "Niet gekoppeld", lastSeen: null }));
  it("onderhoud gaat voor de gemeten toestand", () => expect(monitoringView("maintenance", state("offline"))).toMatchObject({ key: "maintenance", lastSeen: "2026-12-09T10:00:00Z" }));
  it.each([["online", "ok"], ["unknown", "warning"], ["offline", "critical"]])("%s krijgt ernst %s", (s, severity) => expect(monitoringView("active", state(s)).severity).toBe(severity));
});

describe("relativeTime", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it.each([
    ["2026-12-09T11:59:30Z", "zojuist"],
    ["2026-12-09T11:48:00Z", "12 min geleden"],
    ["2026-12-09T09:00:00Z", "3 uur geleden"],
  ])("%s → %s", (iso, text) => expect(relativeTime(iso, now)).toBe(text));
  it("ouder dan een dag: datum", () => expect(relativeTime("2026-12-01T08:00:00Z", now)).toMatch(/dec/));
  it("ongeldige tijd", () => expect(relativeTime("x", now)).toBe("onbekend"));
});
