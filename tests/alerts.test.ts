import { describe, expect, it } from "vitest";
import {
  alertState, alertsHref, describeSchedule, formatAvailability, formatMinutes, formatSeconds, localDateTime,
  RULE_TYPES, parseAlertParams, parseThreshold, ruleSettingsSchema, windowSchema,
} from "@/lib/alerts";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

const NOW = Date.parse("2026-12-09T12:00:00Z");
const alert = (over: Partial<{ status: string; suppressed_reason: string | null; snoozed_until: string | null }> = {}) =>
  ({ status: "open", suppressed_reason: null, snoozed_until: null, ...over });

describe("alertState", () => {
  it("open zonder bijzonderheden", () => expect(alertState(alert(), NOW)).toBe("open"));
  it("bevestigd", () => expect(alertState(alert({ status: "acknowledged" }), NOW)).toBe("acknowledged"));
  it("snooze in de toekomst telt", () => expect(alertState(alert({ snoozed_until: "2026-12-09T13:00:00Z" }), NOW)).toBe("snoozed"));
  it("verlopen snooze telt niet", () => expect(alertState(alert({ snoozed_until: "2026-12-09T11:00:00Z" }), NOW)).toBe("open"));
  it("onderdrukt gaat voor gesnoozed", () => expect(alertState(alert({ suppressed_reason: "maintenance", snoozed_until: "2026-12-09T13:00:00Z" }), NOW)).toBe("suppressed"));
  it("opgelost gaat voor alles", () => expect(alertState(alert({ status: "resolved", suppressed_reason: "parent_down" }), NOW)).toBe("resolved"));
});

describe("parseAlertParams en alertsHref", () => {
  it("standaard: actieve alerts, pagina 1", () => expect(parseAlertParams({})).toEqual({ filter: "actief", severity: "", q: "", page: 1 }));
  it("onbekende waarden vallen terug", () => expect(parseAlertParams({ status: "weg", ernst: "hoog", page: "-3" })).toEqual({ filter: "actief", severity: "", q: "", page: 1 }));
  it("begrenst zoekterm en pagina", () => {
    const p = parseAlertParams({ q: ` ${"x".repeat(150)} `, page: "999999" });
    expect(p.q).toHaveLength(100);
    expect(p.page).toBe(10_000);
  });
  it("laat standaardwaarden weg uit de URL", () => expect(alertsHref(parseAlertParams({}))).toBe("/alerts"));
  it("heen en terug gelijk", () => {
    const p = parseAlertParams({ status: "opgelost", ernst: "critical", q: "SW-01", page: "2" });
    const url = new URL(alertsHref(p), "http://x");
    expect(parseAlertParams(Object.fromEntries(url.searchParams))).toEqual(p);
  });
});

describe("onderhoud: omschrijving en invoer", () => {
  it("eenmalig in Nederlandse tijd", () => {
    const text = describeSchedule({ recurrence: "once", starts_at: "2026-12-14T21:00:00Z", ends_at: "2026-12-15T01:00:00Z", weekdays: null, start_time: null, duration_minutes: null }, nl);
    expect(text).toContain("22:00");
    expect(text).toContain("02:00");
  });
  it("wekelijks met gesorteerde dagen", () => expect(describeSchedule({ recurrence: "weekly", starts_at: "2026-12-01T00:00:00Z", ends_at: null, weekdays: [3, 1], start_time: "22:00:00", duration_minutes: 180 }, nl))
    .toBe("Elke ma, wo om 22:00, 3 uur"));
  it("dagelijks met einddatum", () => expect(describeSchedule({ recurrence: "daily", starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-01-31T22:59:59Z", weekdays: null, start_time: "06:30:00", duration_minutes: 45 }, nl))
    .toMatch(/^Elke dag om 06:30, 45 min · tot 31 jan\.? 2027$/));
  it("datetime-local wordt invoer in Europe/Amsterdam", () => expect(localDateTime("2026-03-29T02:30")).toBe("2026-03-29 02:30:00 Europe/Amsterdam"));
  it.each(["2026-02-30T10:00", "2026-12-14 10:00", "2026-12-14T25:00", "", "x"])("weigert %j", (v) => expect(localDateTime(v)).toBeNull());

  it("eenmalig: einde na begin", () => {
    const r = windowSchema.safeParse({ recurrence: "once", starts: "2026-12-14T22:00", ends: "2026-12-14T21:00" });
    expect(r.success).toBe(false);
  });
  it("eenmalig: hoogstens 30 dagen", () => {
    expect(windowSchema.safeParse({ recurrence: "once", starts: "2026-12-01T00:00", ends: "2026-12-31T23:00" }).success).toBe(true);
    expect(windowSchema.safeParse({ recurrence: "once", starts: "2026-12-01T00:00", ends: "2027-01-02T00:00" }).success).toBe(false);
  });
  it("wekelijks vraagt om een dag", () => {
    expect(windowSchema.safeParse({ recurrence: "weekly", startTime: "22:00", duration: "60", weekdays: [] }).success).toBe(false);
    expect(windowSchema.safeParse({ recurrence: "weekly", startTime: "22:00", duration: "60", weekdays: ["1", "5"] }).success).toBe(true);
  });
  it("dagelijks: duur 5 min tot 24 uur, geldige tijd", () => {
    expect(windowSchema.safeParse({ recurrence: "daily", startTime: "22:00", duration: "4", weekdays: [] }).success).toBe(false);
    expect(windowSchema.safeParse({ recurrence: "daily", startTime: "24:00", duration: "60", weekdays: [] }).success).toBe(false);
    expect(windowSchema.safeParse({ recurrence: "daily", startTime: "00:00", duration: "1440", weekdays: [] }).success).toBe(true);
  });
  it("onbekend soort venster geweigerd", () => expect(windowSchema.safeParse({ recurrence: "monthly" }).success).toBe(false));
});

describe("regels", () => {
  it("drempel per type", () => {
    expect(parseThreshold("cpu_high", "85,5", nl)).toEqual({ ok: true, value: 85.5 });
    expect(parseThreshold("cpu_high", "101", nl).ok).toBe(false);
    expect(parseThreshold("cpu_high", "", nl).ok).toBe(false);
    expect(parseThreshold("cert_expiring", "14", nl)).toEqual({ ok: true, value: 14 });
    expect(parseThreshold("cert_expiring", "14.5", nl).ok).toBe(false);
    expect(parseThreshold("offline", "999", nl)).toEqual({ ok: true, value: null });
  });
  it("netwerk- en dienstregels (ADR 0028): ms in hele getallen, procenten vanaf 0,1", () => {
    expect(parseThreshold("latency_high", "150", nl)).toEqual({ ok: true, value: 150 });
    expect(parseThreshold("latency_high", "12,5", nl)).toEqual({ ok: false, error: "Gebruik hele milliseconden." });
    expect(parseThreshold("response_time_high", "60001", nl).ok).toBe(false);
    expect(parseThreshold("packet_loss_high", "0,5", nl)).toEqual({ ok: true, value: 0.5 });
    expect(parseThreshold("packet_loss_high", "0,05", nl)).toEqual({ ok: false, error: "De drempel ligt tussen 0,1 en 100 %." });
    expect(parseThreshold("error_rate_high", "5", nl)).toEqual({ ok: true, value: 5 });
    for (const type of ["latency_high", "packet_loss_high", "error_rate_high", "response_time_high"] as const) {
      const spec = RULE_TYPES[type].threshold;
      expect(spec.default).toBeGreaterThanOrEqual(spec.min);
      expect(spec.default).toBeLessThanOrEqual(spec.max);
    }
  });
  it("instellingen", () => {
    expect(ruleSettingsSchema.safeParse({ name: " CPU ", severity: "critical", duration: "15", enabled: true }).data).toEqual({ name: "CPU", severity: "critical", duration: 15, enabled: true });
    expect(ruleSettingsSchema.safeParse({ name: "", severity: "critical", duration: "15", enabled: true }).success).toBe(false);
    expect(ruleSettingsSchema.safeParse({ name: "x", severity: "info", duration: "15", enabled: true }).success).toBe(false);
    expect(ruleSettingsSchema.safeParse({ name: "x", severity: "warning", duration: "2000", enabled: true }).success).toBe(false);
  });
});

describe("weergave", () => {
  it("niet gemeten is geen 0 %", () => expect(formatAvailability(null, nl)).toBe("Niet gemeten"));
  it("percentage in nl-NL", () => {
    expect(formatAvailability(94.737, nl)).toBe("94,74 %");
    expect(formatAvailability(100, nl)).toBe("100 %");
  });
  it.each([[0, "0 min"], [45, "45 min"], [60, "1 uur"], [90, "1 uur 30 min"], [1440, "1 dag"], [2880, "2 dagen"]])("%i minuten = %s", (m, text) => expect(formatMinutes(m, nl)).toBe(text));
  it.each([[0, "0 min"], [30, "30 s"], [1800, "30 min"], [3600, "1 uur"]])("%i seconden = %s", (s, text) => expect(formatSeconds(s, nl)).toBe(text));
});
