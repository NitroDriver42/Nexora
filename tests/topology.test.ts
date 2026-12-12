import { describe, expect, it } from "vitest";
import { GROUP_COLUMN_WIDTH, GROUP_HEADER, GROUP_MAX_ROWS, GROUP_ROW_HEIGHT, dependencyOverview, groupKey, groupedLayout, parseGroupMode, vlansByDevice } from "@/lib/topology";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

const label = (t: string) => t.toUpperCase();
const a = { id: "a", name: "Alpha", type: "server", location: "Utrecht" };
const b = { id: "b", name: "Beta", type: "switch", location: null };
const c = { id: "c", name: "Charlie", type: "server", location: "Amsterdam" };

describe("topologie-hulpfuncties", () => {
  it("accepteert alleen bekende groeperingen", () => {
    expect(parseGroupMode("vlan")).toBe("vlan");
    expect(parseGroupMode("toString")).toBe("none");
    expect(parseGroupMode(null)).toBe("none");
  });

  it("leidt VLAN's af uit verbindingen, gesorteerd en zonder dubbelen", () => {
    const v = vlansByDevice([
      { source_component_id: "a", target_component_id: "b", vlan: "20" },
      { source_component_id: "a", target_component_id: "c", vlan: "10" },
      { source_component_id: "a", target_component_id: "b", vlan: "20" },
      { source_component_id: "b", target_component_id: "c", vlan: "  " },
    ]);
    expect(v.get("a")).toEqual(["10", "20"]);
    expect(v.get("b")).toEqual(["20"]);
    expect(v.get("c")).toEqual(["10"]);
  });

  it("geeft apparaten zonder waarde een eigen groep", () => {
    expect(groupKey(b, "location", new Map(), label, nl)).toBe("Geen locatie");
    expect(groupKey(b, "vlan", new Map(), label, nl)).toBe("Geen VLAN");
    expect(groupKey(b, "type", new Map(), label, nl)).toBe("SWITCH");
  });

  it("zet groepen in kolommen met de lege groep achteraan", () => {
    const { headers, positions } = groupedLayout([a, b, c], "location", new Map(), label, nl);
    expect(headers.map((h) => h.key)).toEqual(["Amsterdam", "Utrecht", "Geen locatie"]);
    expect(positions.get("b")!.x).toBeGreaterThan(positions.get("a")!.x);
    expect(positions.size).toBe(3);
  });

  it("breekt een grote groep af over meerdere kolommen", () => {
    const many = Array.from({ length: GROUP_MAX_ROWS + 3 }, (_, i) => ({ id: `w${i}`, name: `WS-${String(i).padStart(2, "0")}`, type: "workstation", location: "Utrecht" }));
    const { headers, positions } = groupedLayout([...many, c], "location", new Map(), label, nl);
    expect(headers[1].key).toBe("Utrecht");
    expect(headers[1].width).toBe(2 * GROUP_COLUMN_WIDTH - 20);
    expect(Math.max(...many.map((d) => positions.get(d.id)!.y))).toBeLessThan(GROUP_HEADER + GROUP_MAX_ROWS * GROUP_ROW_HEIGHT);
    expect(positions.get(`w${GROUP_MAX_ROWS}`)!.x).toBe(headers[1].x + GROUP_COLUMN_WIDTH);
  });

  it("negeert afhankelijkheden naar apparaten buiten de selectie", () => {
    const { dependsOn, usedBy } = dependencyOverview([a, b], [
      { id: "1", component_id: "a", depends_on_id: "b" },
      { id: "2", component_id: "a", depends_on_id: "c" },
    ]);
    expect(dependsOn.get("a")).toEqual(["b"]);
    expect(usedBy.get("b")).toEqual(["a"]);
    expect(usedBy.has("c")).toBe(false);
  });
});
