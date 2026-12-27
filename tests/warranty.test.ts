import { describe, expect, it } from "vitest";
import { inventoryHref, parseInventoryParams } from "@/lib/inventory";
import { validDate, warrantyState, warrantyWindow } from "@/lib/warranty";

const now = new Date("2026-12-27T12:00:00Z");

describe("garantie", () => {
  it("deelt in: verlopen, binnen 90 dagen, geldig of onbekend", () => {
    expect(warrantyState("2026-12-26", now)).toBe("verlopen");
    expect(warrantyState("2026-12-27", now)).toBe("binnenkort"); // de laatste dag telt nog mee
    expect(warrantyState("2027-03-27", now)).toBe("binnenkort");
    expect(warrantyState("2027-03-28", now)).toBe("geldig");
    expect(warrantyState(null, now)).toBeNull();
  });
  it("rekent met de Nederlandse dag, ook rond middernacht en de zomertijd", () => {
    expect(warrantyWindow(new Date("2026-12-27T23:30:00Z")).today).toBe("2026-12-28");
    expect(warrantyWindow(new Date("2026-07-01T22:30:00Z")).today).toBe("2026-07-02");
    expect(warrantyWindow(now)).toEqual({ today: "2026-12-27", soon: "2027-03-27" });
  });
  it("accepteert alleen bestaande datums", () => {
    for (const value of [null, "", "2028-02-29"]) expect(validDate(value)).toBe(true);
    for (const value of ["2027-02-29", "27-12-2026", "2026-13-01", "morgen"]) expect(validDate(value)).toBe(false);
  });
  it("staat als filter in de URL; onbekende waarden vervallen", () => {
    const params = parseInventoryParams({ garantie: "binnenkort", sort: "warranty_until" });
    expect(inventoryHref(params)).toBe("/infrastructure/environment?garantie=binnenkort&sort=warranty_until");
    expect(parseInventoryParams({ garantie: "constructor" }).garantie).toBe("");
  });
});
