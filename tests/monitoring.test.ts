import { describe, expect, it } from "vitest";
import { averageLatest, latestValues, periodStart, seriesFor } from "@/lib/monitoring";

const samples = [
  { id: "1", component_id: "srv-a", metric: "cpu_percent", value: 20, unit: "%", source: "integration" as const, recorded_at: "2026-01-01T10:00:00.000Z" },
  { id: "2", component_id: "srv-a", metric: "cpu_percent", value: 40, unit: "%", source: "integration" as const, recorded_at: "2026-01-01T11:00:00.000Z" },
  { id: "3", component_id: "srv-b", metric: "cpu_percent", value: 60, unit: "%", source: "manual" as const, recorded_at: "2026-01-01T10:00:00.000Z" },
  { id: "4", component_id: "srv-a", metric: "memory_percent", value: 25, unit: "%", source: "integration" as const, recorded_at: "2026-01-01T11:00:00.000Z" },
];

describe("monitoring helpers", () => {
  it("uses only the most recent sample per device and metric for a current summary", () => {
    expect(latestValues(samples).map((sample) => sample.id).sort()).toEqual(["2", "3", "4"]);
    expect(averageLatest(samples, "cpu_percent")).toBe(50);
  });
  it("keeps historic chart series in chronological order", () => {
    const chart = seriesFor([...samples].reverse(), [{ key: "cpu_percent", label: "CPU", color: "teal" }]);
    expect(chart[0].points.map((point) => point.value)).toEqual([20, 60, 40]);
  });
  it("calculates the requested monitoring window", () => {
    expect(periodStart("6h", new Date("2026-01-01T12:00:00.000Z"))).toBe("2026-01-01T06:00:00.000Z");
  });
  it("sorteert gelijke tijdstippen deterministisch ongeacht invoervolgorde", () => {
    const tied = [
      { id:"z", component_id:"srv-b", metric:"cpu_percent", value:30, unit:"%", source:"demo" as const, recorded_at:"2026-01-01T10:00:00.000Z" },
      { id:"b", component_id:"srv-a", metric:"cpu_percent", value:20, unit:"%", source:"demo" as const, recorded_at:"2026-01-01T10:00:00.000Z" },
      { id:"a", component_id:"srv-a", metric:"cpu_percent", value:10, unit:"%", source:"demo" as const, recorded_at:"2026-01-01T10:00:00.000Z" },
    ];
    const result = (items: typeof tied) => seriesFor(items,[{key:"cpu_percent",label:"CPU",color:"teal"}])[0].points.map((p)=>p.value);
    expect(result(tied)).toEqual(result([...tied].reverse()));
    expect(result(tied)).toEqual(result([tied[1], tied[2], tied[0]]));
  });
});
