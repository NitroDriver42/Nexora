import { describe, expect, it } from "vitest";
import { ilikeTerm, inventoryHref, looksLikeIp, parseInventoryParams } from "@/lib/inventory";

describe("parseInventoryParams", () => {
  it("geeft standaardwaarden zonder parameters", () => {
    expect(parseInventoryParams({})).toEqual({ q: "", type: "", status: "", location: "", hardware: false, garantie: "", sort: "name", dir: "asc", page: 1 });
  });
  it("accepteert alleen bekende waarden", () => {
    const params = parseInventoryParams({ type: "server", status: "offline", sort: "ip_address", dir: "desc", page: "3", hardware: "1", location: "6F9619FF-8B86-D011-B42D-00C04FC964FF" });
    expect(params).toMatchObject({ type: "server", status: "offline", sort: "ip_address", dir: "desc", page: 3, hardware: true, location: "6f9619ff-8b86-d011-b42d-00c04fc964ff" });
  });
  it("weigert onbekende of gevaarlijke waarden", () => {
    const params = parseInventoryParams({ type: "drop table", status: "valueOf", sort: "constructor", dir: "sideways", page: "-4", location: "1 or 1=1", hardware: "ja" });
    expect(params).toMatchObject({ type: "", status: "", sort: "name", dir: "asc", page: 1, location: "", hardware: false });
    expect(parseInventoryParams({ page: "99999999" }).page).toBe(10_000);
    expect(parseInventoryParams({ q: "x".repeat(500) }).q).toHaveLength(100);
    expect(parseInventoryParams({ q: ["a", "b"] }).q).toBe("a");
    expect(parseInventoryParams({ status: "active" }).status).toBe("online");
  });
});

describe("inventoryHref", () => {
  it("laat standaardwaarden weg en behoudt de rest", () => {
    const params = parseInventoryParams({ q: "SW-TLB", status: "offline" });
    expect(inventoryHref(params)).toBe("/infrastructure/environment?q=SW-TLB&status=offline");
    expect(inventoryHref(params, { page: 2, sort: "status", dir: "desc" })).toBe("/infrastructure/environment?q=SW-TLB&status=offline&sort=status&dir=desc&page=2");
    expect(inventoryHref(parseInventoryParams({}))).toBe("/infrastructure/environment");
  });
});

describe("zoeken", () => {
  it("herkent IP-achtige termen", () => {
    expect(looksLikeIp("10.20.")).toBe(true);
    expect(looksLikeIp("10")).toBe(true);
    expect(looksLikeIp("fe80::1")).toBe(true);
    expect(looksLikeIp("SRV-APP")).toBe(false);
    expect(looksLikeIp("cafe")).toBe(false);
  });
  it("haalt tekens met speciale betekenis uit het ilike-patroon", () => {
    expect(ilikeTerm("srv")).toBe('"%srv%"');
    expect(ilikeTerm('a"),id.eq.(x')).toBe('"%aid.eq.x%"');
    expect(ilikeTerm("100%_\\")).toBe('"%100%"');
  });
});
