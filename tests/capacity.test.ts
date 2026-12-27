import { describe, expect, it } from "vitest";
import { forecastDevices, forecastFull } from "@/lib/capacity";

const now = new Date("2026-12-27T12:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
/** Veertien dagvakken, het laatste midden een halve dag geleden. */
const series = (value: (daysAgo: number) => number) => Array.from({ length: 14 }, (_, i) => 13.5 - i).map((d) => ({ at: ago(d), value: value(d) }));

describe("opslag vol over N dagen", () => {
  it("trekt een stijgende lijn door naar 95%", () => {
    const forecast = forecastFull(series((d) => 80 - d), now)!;
    expect(forecast.current).toBeCloseTo(80);
    expect(forecast.perDay).toBeCloseTo(1);
    expect(forecast.daysLeft).toBe(15);
    expect(forecast.fullOn.slice(0, 10)).toBe("2027-01-11");
  });
  it("zegt niets bij een vlakke, dalende of grillige lijn", () => {
    expect(forecastFull(series(() => 93), now)).toBeNull();
    expect(forecastFull(series((d) => 80 + d / 2), now)).toBeNull();
    expect(forecastFull(series((d) => 85 + (Math.round(d) % 2 ? 2 : -2) - d / 10), now)).toBeNull();
  });
  it("kijkt niet verder dan 30 dagen vooruit", () => {
    expect(forecastFull(series((d) => 50 - d), now)).toBeNull();
  });
  it("rekent na opruimen alleen met de dagen erna", () => {
    const cleaned = forecastFull(series((d) => (d > 6 ? 95 - d : 82 - d)), now)!;
    expect(cleaned.perDay).toBeCloseTo(1);
    expect(cleaned.daysLeft).toBe(13);
    expect(forecastFull(series((d) => (d > 2 ? 90 : 82 - d)), now)).toBeNull(); // te kort na het opruimen
  });
  it("is nu vol als de grens al bereikt is, en zwijgt over een apparaat dat niets meer stuurt", () => {
    expect(forecastFull(series((d) => 97 - d / 2), now)!.daysLeft).toBe(0);
    expect(forecastFull(series((d) => 80 - d).slice(0, 10), now)).toBeNull();
    expect(forecastFull([], now)).toBeNull();
  });
  it("zet per apparaat de eerste die volloopt bovenaan", () => {
    const rows = [["a", 70], ["b", 85], ["c", 20]].flatMap(([id, end]) => Array.from({ length: 14 }, (_, i) => ({ component_id: String(id), bucket: ago(14 - i), avg_value: String(Number(end) - (13.5 - i)) })));
    expect(forecastDevices(rows, now).map((row) => [row.componentId, row.daysLeft])).toEqual([["b", 10], ["a", 25]]);
  });
});
