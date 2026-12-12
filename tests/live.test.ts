import { describe, expect, it } from "vitest";
import { POLL_MS, announceAlerts, isBusy, nextDelay, parseLiveResponse } from "@/lib/live";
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
