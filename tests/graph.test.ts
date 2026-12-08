import { describe, expect, it } from "vitest";
import { defaultPositions, impactOf } from "@/lib/graph";

const deps = [
  { component_id: "erp", depends_on_id: "app" },
  { component_id: "app", depends_on_id: "db" },
  { component_id: "db", depends_on_id: "fw" },
  { component_id: "ws", depends_on_id: "fw" },
];

describe("impactOf", () => {
  it("vindt directe en indirecte afhankelijken", () => {
    expect(impactOf(deps, "fw").sort()).toEqual(["app", "db", "erp", "ws"]);
    expect(impactOf(deps, "db").sort()).toEqual(["app", "erp"]);
  });
  it("geeft niets terug als niemand afhankelijk is", () => {
    expect(impactOf(deps, "erp")).toEqual([]);
  });
  it("loopt niet vast op cycli en bevat het component zelf niet", () => {
    const cyc = [...deps, { component_id: "fw", depends_on_id: "erp" }];
    const r = impactOf(cyc, "fw");
    expect(r).not.toContain("fw");
    expect(new Set(r).size).toBe(r.length);
  });
});

describe("defaultPositions", () => {
  it("behoudt opgeslagen posities en plaatst nieuwe onder elkaar per kolom", () => {
    const p = defaultPositions([
      { id: "a", type: "server", pos_x: 10, pos_y: 20 },
      { id: "b", type: "server", pos_x: null, pos_y: null },
      { id: "c", type: "server", pos_x: null, pos_y: null },
    ]);
    expect(p.a).toEqual({ x: 10, y: 20 });
    expect(p.c.y).toBeGreaterThan(p.b.y);
  });
});
