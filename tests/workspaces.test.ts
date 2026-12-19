import { describe, expect, it } from "vitest";
import { ASSET_CLASSES, assetClass, explorerHref, metricsSince, parseExplorerParams, sortAssets, summarizeClasses, type ExplorerAsset } from "@/lib/explorer";
import { PERMISSIONS, accessHref, describeMembershipChange, initials, inviteHoursLeft, parseAccessParams } from "@/lib/access";
import { alertFocusHref, parseAlertParams } from "@/lib/alerts";
import { TYPES } from "@/lib/types";
import { translator } from "@/lib/i18n";

const ID = "6f1c2a7e-3b4d-4c5e-8f90-1a2b3c4d5e6f";
const t = translator("nl");

const asset = (over: Partial<ExplorerAsset>): ExplorerAsset => ({ id: over.name ?? "x", name: "x", type: "server", health: "online", healthRank: 4, ip: null, location: null, alerts: 0, critical: 0, ...over });

describe("infrastructuurverkenner", () => {
  it("deelt elke componentsoort in precies één klasse in", () => {
    for (const type of Object.keys(TYPES)) {
      const hits = ASSET_CLASSES.filter((item) => (item.types as readonly string[]).includes(type));
      expect(hits.map((item) => item.key), type).toHaveLength(1);
    }
    expect(assetClass("iets-nieuws")).toBe("overig");
    expect(assetClass("kubernetes")).toBe("containers");
  });

  it("leest filters uit de URL en negeert onzin", () => {
    expect(parseExplorerParams({})).toEqual({ klasse: "", status: "", q: "", sort: "status", asset: "" });
    expect(parseExplorerParams({ klasse: "netwerk", status: "offline", q: ` ${"a".repeat(150)} `, sort: "belasting", asset: ID }))
      .toEqual({ klasse: "netwerk", status: "offline", q: "a".repeat(100), sort: "belasting", asset: ID });
    expect(parseExplorerParams({ klasse: "drop table", status: "kapot", sort: "x", asset: "1 or 1=1" })).toEqual({ klasse: "", status: "", q: "", sort: "status", asset: "" });
  });

  it("schrijft alleen afwijkende waarden in de URL, en terug geeft dezelfde filters", () => {
    expect(explorerHref(parseExplorerParams({}))).toBe("/infrastructure");
    const params = parseExplorerParams({ klasse: "vm", status: "unknown", q: "SW 01", sort: "alerts", asset: ID });
    const url = new URL(explorerHref(params), "http://x");
    expect(parseExplorerParams(Object.fromEntries(url.searchParams))).toEqual(params);
    expect(explorerHref(params, { asset: "" })).not.toContain("asset=");
  });

  it("sorteert op status, belasting en alerts zonder de invoer te wijzigen", () => {
    const list = [asset({ name: "b", healthRank: 4, cpu: 20 }), asset({ name: "a", healthRank: 1, memory: 95 }), asset({ name: "c", healthRank: 4, alerts: 2, critical: 1 })];
    expect(sortAssets(list, "status").map((item) => item.name)).toEqual(["a", "c", "b"]);
    expect(sortAssets(list, "belasting").map((item) => item.name)).toEqual(["a", "b", "c"]);
    expect(sortAssets(list, "alerts").map((item) => item.name)).toEqual(["c", "a", "b"]);
    expect(sortAssets(list, "naam").map((item) => item.name)).toEqual(["a", "b", "c"]);
    expect(list.map((item) => item.name)).toEqual(["b", "a", "c"]);
  });

  it("telt per klasse apparaten, status en alerts, ook lege klassen", () => {
    const summary = summarizeClasses([asset({ name: "s1" }), asset({ name: "s2", health: "offline", alerts: 3 }), asset({ name: "fw", type: "firewall", health: "unmeasured" }), asset({ name: "?", type: "onbekend" })]);
    expect(summary).toHaveLength(ASSET_CLASSES.length);
    const servers = summary.find((item) => item.key === "servers")!;
    expect([servers.total, servers.health.offline, servers.health.online, servers.alerts]).toEqual([2, 1, 1, 3]);
    expect(summary.find((item) => item.key === "netwerk")!.health.unmeasured).toBe(1);
    expect(summary.find((item) => item.key === "overig")!.total).toBe(1);
    expect(summary.find((item) => item.key === "databases")!.total).toBe(0);
  });

  it("kijkt voor belasting 24 uur terug", () => {
    expect(metricsSince(Date.parse("2026-12-19T12:00:00Z"))).toBe("2026-12-18T12:00:00.000Z");
  });
});

describe("toegang", () => {
  it("leest filters en een gekozen lid uit de URL", () => {
    expect(parseAccessParams({})).toEqual({ q: "", role: "", lid: "" });
    expect(parseAccessParams({ q: " Jan ", role: "engineer", lid: ID })).toEqual({ q: "Jan", role: "engineer", lid: ID });
    expect(parseAccessParams({ role: "superadmin", lid: "niet-een-id" })).toEqual({ q: "", role: "", lid: "" });
    expect(accessHref({ q: "", role: "", lid: "" })).toBe("/access");
    expect(accessHref({ q: "a b", role: "viewer", lid: ID })).toBe(`/access?q=a+b&role=viewer&lid=${ID}`);
  });

  it("maakt een monogram van twee letters", () => {
    expect(initials("Joshua Brinkman")).toBe("JB");
    expect(initials("piet.de.vries@example.test")).toBe("PD");
    expect(initials("x")).toBe("X");
  });

  it("toont de rechten zoals RLS ze afdwingt: lezers wijzigen niets", () => {
    expect(PERMISSIONS.every((row) => row.viewer.level !== "full")).toBe(true);
    expect(PERMISSIONS.find((row) => row.area === "Auditlog")!.viewer.level).toBe("none");
  });

  it("beschrijft wijzigingen in lidmaatschappen", () => {
    const names = new Map([["u1", "Anna"]]);
    const row = (action: string, before: unknown, after: unknown) => ({ id: 1, action, created_at: "", user_id: null, old_data: before, new_data: after });
    expect(describeMembershipChange(row("INSERT", null, { user_id: "u1", role: "viewer" }), names, t).text).toBe("Anna toegevoegd als alleen lezen");
    expect(describeMembershipChange(row("UPDATE", { user_id: "u1", role: "viewer" }, { user_id: "u1", role: "admin" }), names, t).text).toBe("Anna: alleen lezen → beheerder");
    expect(describeMembershipChange(row("DELETE", { user_id: "weg", role: "engineer" }, null), names, t).text).toBe("een voormalig lid verwijderd (was engineer)");
    expect(describeMembershipChange(row("UPDATE", { user_id: "u1", role: "admin" }, { user_id: "u1", role: "admin" }), names, t).kind).toBe("changed");
  });

  it("rekent uit hoe lang een uitnodigingslink nog geldt", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(inviteHoursLeft("2026-12-19T10:30:00Z", 24, now)).toBe(23);
    expect(inviteHoursLeft("2026-12-18T11:00:00Z", 24, now)).toBeLessThanOrEqual(0);
    expect(inviteHoursLeft(null, 24, now)).toBeNull();
  });
});

describe("alerts: gekozen alert in de URL", () => {
  it("voegt de alert toe aan dezelfde filters", () => {
    expect(alertFocusHref(parseAlertParams({}), ID)).toBe(`/alerts?alert=${ID}`);
    expect(alertFocusHref(parseAlertParams({ status: "opgelost", page: "2" }), ID)).toBe(`/alerts?status=opgelost&page=2&alert=${ID}`);
  });
});
