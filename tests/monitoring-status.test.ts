import { describe, expect, it } from "vitest";
import { collectorNote, relativeTime } from "@/lib/monitoring-status";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

const state = (s: string) => ({ state: s, last_seen_at: "2026-12-09T10:00:00Z", interval_s: 60, state_since: "2026-12-09T09:00:00Z" });

describe("relativeTime", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  it.each([
    ["2026-12-09T11:59:30Z", "zojuist"],
    ["2026-12-09T11:48:00Z", "12 min geleden"],
    ["2026-12-09T09:00:00Z", "3 uur geleden"],
  ])("%s → %s", (iso, text) => expect(relativeTime(iso, nl, now)).toBe(text));
  it("ouder dan een dag: datum", () => expect(relativeTime("2026-12-01T08:00:00Z", nl, now)).toMatch(/dec/));
  it("ongeldige tijd", () => expect(relativeTime("x", nl, now)).toBe("onbekend"));
});

describe("collectorNote", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  const measured = (checked: string | null, problem: string | null) => ({ ...state("unknown"), collector_checked_at: checked, collector_problem: problem });
  it("zwijgt bij een eigen agent en bij een gewoon antwoord", () => {
    expect(collectorNote(null, nl, now)).toBeNull();
    expect(collectorNote(measured(null, null), nl, now)).toBeNull();
    expect(collectorNote(measured("2026-12-11T11:59:30Z", null), nl, now)).toBeNull();
  });
  it("noemt de reden, en zegt het als de collector zelf stil is", () => {
    expect(collectorNote(measured("2026-12-11T11:59:30Z", "no_reply"), nl, now)).toContain("geen antwoord");
    expect(collectorNote(measured("2026-12-11T11:59:30Z", "other_device"), nl, now)).toContain("ander apparaat");
    expect(collectorNote(measured("2026-12-11T11:50:00Z", "no_reply"), nl, now)).toBe("de collector meet nu niet");
  });
});
