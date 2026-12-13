import { describe, expect, it } from "vitest";
import { dayStart, describeChange, formatValue, historyHref, parseHistoryParams, referencedIds, toChanges } from "@/lib/history";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

const ID = "6f9619ff-8b86-4011-b42d-00c04fc964ff";

describe("filters", () => {
  it("accepteert alleen geldige waarden", () => {
    expect(parseHistoryParams({})).toEqual({ kind: "", device: "", q: "", from: "", to: "", before: "", key: "" });
    expect(parseHistoryParams({ soort: "toString", apparaat: "1 or 1=1", van: "2026-02-31", tot: "gisteren", voor: "nu", na: "audit:1" }))
      .toEqual({ kind: "", device: "", q: "", from: "", to: "", before: "", key: "" });
    expect(parseHistoryParams({ soort: "change", van: "2026-12-01", voor: "2026-12-11T09:00:00.123456+00:00", na: "audit:00000000000000000012" }))
      .toMatchObject({ kind: "change", from: "2026-12-01", before: "2026-12-11T09:00:00.123456+00:00", key: "audit:00000000000000000012" });
    // Een halve cursor is geen cursor.
    expect(parseHistoryParams({ voor: "2026-12-11T09:00:00Z" }).before).toBe("");
  });
  it("bladeren houdt het filter vast; een ander filter begint bovenaan", () => {
    const params = parseHistoryParams({ soort: "event", voor: "2026-12-11T09:00:00+00:00", na: `event:${ID}` });
    expect(historyHref(params)).toBe("/infrastructure/history?soort=event");
    expect(parseHistoryParams(Object.fromEntries(new URL(historyHref(params, { before: params.before, key: params.key }), "http://x").searchParams))).toEqual(params);
  });
  it("rekent dagen in Nederlandse tijd, ook rond de zomertijd", () => {
    expect(dayStart("2026-12-11")).toBe("2026-12-10T23:00:00.000Z");
    expect(dayStart("2026-07-01")).toBe("2026-06-30T22:00:00.000Z");
    expect(dayStart("2026-03-29")).toBe("2026-03-28T23:00:00.000Z");
    expect(dayStart("2026-03-29", true)).toBe("2026-03-29T22:00:00.000Z");
    expect(dayStart("2026-10-25", true)).toBe("2026-10-25T23:00:00.000Z");
    expect(dayStart("")).toBeUndefined();
  });
});

describe("weergave", () => {
  it("noemt onderwerp en actie", () => {
    expect(describeChange("topology_connections", "DELETE", nl)).toBe("Verbinding verwijderd");
    expect(describeChange("onbekend", null, nl)).toBe("Gegevens gewijzigd");
  });
  it("vertaalt waarden en toont nooit een kaal id", () => {
    const names = new Map([[ID, "Tilburg"]]);
    expect(formatValue("components", "location_id", ID, names, nl)).toBe("Tilburg");
    expect(formatValue("components", "location_id", ID, new Map(), nl)).toBe("niet meer aanwezig");
    expect(formatValue("components", "status", "active", names, nl)).toBe("In gebruik");
    expect(formatValue("components", "status", "constructor", names, nl)).toBe("constructor");
    expect(formatValue("components", "owner_name", null, names, nl)).toBe("leeg");
    expect(formatValue("components", "is_outdated", false, names, nl)).toBe("nee");
    expect(formatValue("components", "cert_expires_on", "2026-12-31", names, nl)).toBe("31 dec 2026");
    expect(formatValue("components", "description", "x".repeat(500), names, nl)).toHaveLength(120);
  });
  it("verzamelt verwijzingen en negeert vreemde invoer", () => {
    expect(toChanges("x")).toEqual([]);
    expect(referencedIds(toChanges([{ field: "a", old: null, new: ID }, { field: "b", old: ID, new: "x" }, 3]))).toEqual([ID]);
  });
});
