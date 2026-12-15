"use client";

import { useMemo, useState } from "react";
import { useT } from "@/components/I18nProvider";
import { formatRate } from "@/lib/topology-metrics";

export type Flow = { id: string; source: string; target: string; sourceName: string; targetName: string; value: number };

const W = 640, LEFT = 190, RIGHT = W - 190, BAR = 10, GAP = 6, MIN = 3;

/**
 * Een eenvoudige sankey met twee kolommen: bron links, bestemming rechts, bandbreedte naar gemeten Mb/s.
 * Eén tint (grootte, geen identiteit); de tabel eronder geeft dezelfde getallen. Meer dan `limit` stromen: de kleinste
 * worden "Overig", zodat de figuur leesbaar blijft.
 */
export default function Sankey({ flows, limit = 18 }: { flows: Flow[]; limit?: number }) {
  const t = useT();
  const [hover, setHover] = useState<string | null>(null);
  const layout = useMemo(() => {
    const sorted = [...flows].sort((a, b) => b.value - a.value);
    const top = sorted.slice(0, limit);
    const rest = sorted.slice(limit);
    if (rest.length) top.push({ id: "overig", source: "overig-bron", target: "overig-doel", sourceName: t("Overig ({n})", { n: rest.length }), targetName: t("Overig ({n})", { n: rest.length }), value: rest.reduce((s, f) => s + f.value, 0) });
    const total = top.reduce((s, f) => s + f.value, 0) || 1;
    const side = (key: "source" | "target") => {
      const sums = new Map<string, { name: string; value: number }>();
      for (const f of top) { const id = f[key], s = sums.get(id) ?? { name: key === "source" ? f.sourceName : f.targetName, value: 0 }; s.value += f.value; sums.set(id, s); }
      return [...sums].sort((a, b) => b[1].value - a[1].value);
    };
    const left = side("source"), right = side("target");
    const usable = Math.max(180, Math.max(left.length, right.length) * 26);
    const scale = (v: number) => Math.max(MIN, (v / total) * usable);
    const place = (list: typeof left) => { let y = 8; return new Map(list.map(([id, s]) => { const h = scale(s.value); const p = { y, h, name: s.name, value: s.value }; y += h + GAP; return [id, p]; })); };
    const L = place(left), R = place(right);
    const height = Math.max(...[...L.values(), ...R.values()].map((p) => p.y + p.h)) + 8;
    const usedL = new Map<string, number>(), usedR = new Map<string, number>();
    const bands = top.map((f) => {
      const a = L.get(f.source)!, b = R.get(f.target)!;
      const h = Math.max(1, Math.min(a.h, b.h, scale(f.value)));
      const ya = a.y + (usedL.get(f.source) ?? 0), yb = b.y + (usedR.get(f.target) ?? 0);
      usedL.set(f.source, (usedL.get(f.source) ?? 0) + h); usedR.set(f.target, (usedR.get(f.target) ?? 0) + h);
      const x1 = LEFT + BAR, x2 = RIGHT, mid = (x1 + x2) / 2;
      return { f, d: `M${x1},${ya} C${mid},${ya} ${mid},${yb} ${x2},${yb} L${x2},${yb + h} C${mid},${yb + h} ${mid},${ya + h} ${x1},${ya + h} Z` };
    });
    return { L, R, bands, height };
  }, [flows, limit, t]);

  const label = flows.length === 1 ? t("Eén gemeten verkeersstroom.") : t("{n} gemeten verkeersstromen.", { n: flows.length });
  return <svg viewBox={`0 0 ${W} ${layout.height}`} className="sankey" role="img" aria-label={`${label} ${t("De tabel eronder bevat dezelfde getallen.")}`}>
    {layout.bands.map(({ f, d }) => <path key={f.id} d={d} className={`sankey-band${hover === f.id ? " is-hot" : hover ? " is-dim" : ""}`} onPointerEnter={() => setHover(f.id)} onPointerLeave={() => setHover(null)}>
      <title>{`${f.sourceName} → ${f.targetName}: ${formatRate(f.value, t)}`}</title>
    </path>)}
    {[...layout.L].map(([id, p]) => <g key={`l${id}`}><rect x={LEFT} y={p.y} width={BAR} height={p.h} rx={1} className="sankey-node" />
      <text x={LEFT - 6} y={p.y + p.h / 2} dy="0.35em" textAnchor="end" className="sankey-label">{p.name.length > 24 ? `${p.name.slice(0, 23)}…` : p.name}</text></g>)}
    {[...layout.R].map(([id, p]) => <g key={`r${id}`}><rect x={RIGHT} y={p.y} width={BAR} height={p.h} rx={1} className="sankey-node" />
      <text x={RIGHT + BAR + 6} y={p.y + p.h / 2} dy="0.35em" className="sankey-label">{p.name.length > 24 ? `${p.name.slice(0, 23)}…` : p.name}</text></g>)}
  </svg>;
}
