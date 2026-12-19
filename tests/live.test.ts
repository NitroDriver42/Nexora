import { describe, expect, it } from "vitest";
import { POLL_MS, announceAlerts, isBusy, nextDelay, parseCursor, parseLiveResponse, parsePopupSetting, popupsFor, type AlertNews } from "@/lib/live";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

describe("live bijwerken", () => {
  it("wacht na fouten steeds langer, hoogstens vijf minuten", () => {
    expect(nextDelay(0)).toBe(POLL_MS);
    expect(nextDelay(2)).toBe(120_000);
    expect(nextDelay(50)).toBe(300_000);
  });
  it("vertrouwt alleen een volledig antwoord", () => {
    const state = { org: "a", alerts: 1, critical: 0, stamp: "x" };
    expect(parseLiveResponse(state)).toEqual(state);
    for (const value of [null, "x", { ...state, alerts: "1" }, { alerts: 1, critical: 0, stamp: "x" }]) expect(parseLiveResponse(value)).toBeNull();
  });
  it("spreekt de stand uit", () => {
    expect(announceAlerts({ alerts: 0, critical: 0 }, nl)).toBe("Geen actieve alerts meer.");
    expect(announceAlerts({ alerts: 1, critical: 0 }, nl)).toBe("1 actieve alert.");
    expect(announceAlerts({ alerts: 3, critical: 2 }, nl)).toBe("3 actieve alerts, waarvan 2 kritiek.");
  });
  it("stoort niet bij typen, slepen of een open venster", () => {
    const doc = (field: boolean, dialog = false) => ({ activeElement: { matches: () => field }, querySelector: () => dialog ? {} : null }) as unknown as Document;
    expect(isBusy(doc(false), false, 0)).toBe(false);
    expect(isBusy(doc(false), true, 0)).toBe(true);
    expect(isBusy(doc(true), false, 1_000)).toBe(true);
    expect(isBusy(doc(true), false, 61_000)).toBe(false);
    expect(isBusy(doc(false, true), false, 61_000)).toBe(true);
  });
});

const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";
const news = (over: Partial<AlertNews>): AlertNews => ({ activity: 10, alert: A, action: "opened", severity: "warning", title: "CPU hoog", device: "SRV-01", ...over });

describe("pop-up bij een nieuwe alert (ADR 0031)", () => {
  const base = { org: "o", alerts: 1, critical: 0, stamp: "s" };
  it("neemt cursor en geldige meldingen over, en laat ongeldige weg", () => {
    const parsed = parseLiveResponse({ ...base, cursor: 42, news: [news({}), { ...news({}), alert: "geen-uuid" }, { ...news({}), action: "acknowledged" }, { ...news({}), severity: "info" }] });
    expect(parsed).toEqual({ ...base, cursor: 42, news: [news({})] });
    expect(parseLiveResponse({ ...base, cursor: -1 })).toEqual(base);
    expect(parseLiveResponse({ ...base, cursor: 1.5, news: "x" })).toEqual(base);
  });
  it("begrenst het aantal meldingen en de lengte van tekst", () => {
    const parsed = parseLiveResponse({ ...base, news: Array.from({ length: 9 }, (_, i) => news({ activity: i, title: "x".repeat(400) })) });
    expect(parsed?.news).toHaveLength(5);
    expect(parsed?.news?.[0].title).toHaveLength(300);
  });
  it("leest alleen een cursor van cijfers", () => {
    expect(parseCursor("123")).toBe(123);
    for (const value of [null, "", "-1", "1e3", "12a", "1".repeat(16)]) expect(parseCursor(value)).toBeNull();
  });
  it("volgt de instelling: alles, alleen kritiek of uit", () => {
    const items = [news({ activity: 1 }), news({ activity: 2, alert: B, severity: "critical" })];
    expect(popupsFor(items, "all", new Set()).map((item) => item.activity)).toEqual([2, 1]);
    expect(popupsFor(items, "critical", new Set()).map((item) => item.alert)).toEqual([B]);
    expect(popupsFor(items, "off", new Set())).toEqual([]);
  });
  it("toont een alert die al in beeld is niet nog een keer", () => {
    expect(popupsFor([news({}), news({ activity: 11, action: "reopened" })], "all", new Set()).map((item) => item.activity)).toEqual([11]);
    expect(popupsFor([news({})], "all", new Set([A]))).toEqual([]);
  });
  it("onbekende instelling betekent aan", () => {
    expect(parsePopupSetting(null)).toBe("all");
    expect(parsePopupSetting("critical")).toBe("critical");
    expect(parsePopupSetting("off")).toBe("off");
    expect(parsePopupSetting("weet ik veel")).toBe("all");
  });
});
