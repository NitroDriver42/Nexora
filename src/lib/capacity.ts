/**
 * Voorspelling "opslag vol over N dagen": een rechte lijn door de daggemiddelden van de laatste twee weken. Bewust
 * eenvoudig en uitlegbaar. Zonder duidelijke, stijgende lijn komt er geen voorspelling: liever niets dan vals alarm.
 */
export const FORECAST = {
  /** Zoveel dagen terug, in vakken van een dag (vast in public.storage_daily). */
  days: 14,
  /** Vanaf dit percentage noemen we een schijf vol: daarboven gaan systemen al fout. */
  full: 95,
  /** Verder vooruit kijken dan ongeveer twee keer de gemeten periode is gokken. */
  horizonDays: 30,
  minPoints: 4,
  /** Hoe goed de lijn moet passen (R², 0 tot 1). */
  minFit: 0.8,
  /** Zoveel procentpunt minder in een dag is opruimen (of een grotere schijf): daarvoor telt niet mee. */
  cleanupDrop: 3,
} as const;

const DAY_MS = 86_400_000;

export type CapacityPoint = { at: string; value: number };
export type Forecast = { current: number; perDay: number; daysLeft: number; fullOn: string };
export type CapacityRow = { bucket: string; component_id: string; avg_value: number | string };

/** null: te weinig metingen, geen duidelijke groei, of niet vol binnen de horizon. */
export function forecastFull(points: CapacityPoint[], now = new Date()): Forecast | null {
  let sorted = points.map((point) => ({ x: new Date(point.at).getTime() / DAY_MS, y: point.value }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y)).sort((a, b) => a.x - b.x);
  const cleanup = sorted.findLastIndex((point, index) => index > 0 && sorted[index - 1].y - point.y > FORECAST.cleanupDrop);
  if (cleanup > 0) sorted = sorted.slice(cleanup);
  if (sorted.length < FORECAST.minPoints) return null;
  const last = sorted[sorted.length - 1];
  // Een apparaat dat al dagen niets stuurt, krijgt geen voorspelling.
  if (now.getTime() / DAY_MS - last.x > 2) return null;

  const mean = (pick: (point: { x: number; y: number }) => number) => sorted.reduce((sum, point) => sum + pick(point), 0) / sorted.length;
  const mx = mean((point) => point.x), my = mean((point) => point.y);
  const sxx = mean((point) => (point.x - mx) ** 2), sxy = mean((point) => (point.x - mx) * (point.y - my)), syy = mean((point) => (point.y - my) ** 2);
  if (!sxx || !syy) return null;
  const perDay = sxy / sxx;
  if (perDay <= 0 || sxy ** 2 / (sxx * syy) < FORECAST.minFit) return null;

  const nowX = now.getTime() / DAY_MS;
  // De lijn doorgetrokken naar nu: het laatste dagvak is een gemiddelde over de afgelopen 24 uur.
  const current = Math.min(100, my + perDay * (nowX - mx));
  const daysLeft = Math.max(0, (FORECAST.full - current) / perDay);
  if (daysLeft > FORECAST.horizonDays) return null;
  return { current, perDay, daysLeft: Math.round(daysLeft), fullOn: new Date(now.getTime() + daysLeft * DAY_MS).toISOString() };
}

/** Eén voorspelling per apparaat, de eerste die vol raakt bovenaan. `offsetMs`: van het begin naar het midden van een dagvak. */
export function forecastDevices(rows: CapacityRow[], now = new Date(), offsetMs = DAY_MS / 2): (Forecast & { componentId: string })[] {
  const byDevice = new Map<string, CapacityPoint[]>();
  for (const row of rows) {
    const list = byDevice.get(row.component_id) ?? [];
    list.push({ at: new Date(new Date(row.bucket).getTime() + offsetMs).toISOString(), value: Number(row.avg_value) });
    byDevice.set(row.component_id, list);
  }
  return [...byDevice].flatMap(([componentId, points]) => { const forecast = forecastFull(points, now); return forecast ? [{ componentId, ...forecast }] : []; })
    .sort((a, b) => a.fullOn.localeCompare(b.fullOn) || a.componentId.localeCompare(b.componentId));
}
