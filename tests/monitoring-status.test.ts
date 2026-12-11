import { describe, expect, it } from "vitest";
import { collectorNote, monitoringView, relativeTime } from "@/lib/monitoring-status";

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

describe("collectorNote", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const measured = (checked: string | null, problem: string | null) => ({ ...state("unknown"), collector_checked_at: checked, collector_problem: problem });
  it("zwijgt bij een eigen agent en bij een gewoon antwoord", () => {
    expect(collectorNote(null, now)).toBeNull();
    expect(collectorNote(measured(null, null), now)).toBeNull();
    expect(collectorNote(measured("2026-12-11T11:59:30Z", null), now)).toBeNull();
  });
  it("noemt de reden, en zegt het als de collector zelf stil is", () => {
    expect(collectorNote(measured("2026-12-11T11:59:30Z", "no_reply"), now)).toContain("geen antwoord");
    expect(collectorNote(measured("2026-12-11T11:59:30Z", "other_device"), now)).toContain("ander apparaat");
    expect(collectorNote(measured("2026-12-11T11:50:00Z", "no_reply"), now)).toBe("de collector meet nu niet");
  });
});
