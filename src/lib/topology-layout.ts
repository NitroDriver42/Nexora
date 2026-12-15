/**
 * Indelingen voor de topologiekaart (ADR 0025). Zuiver en deterministisch: dezelfde invoer geeft dezelfde posities,
 * zodat een gedeelde link dezelfde kaart toont. Geen bibliotheek: React Flow tekent, deze functies rekenen.
 * Posities zijn de linkerbovenhoek van een knooppunt, zoals React Flow verwacht.
 */
import { m, type Msg } from "@/lib/i18n";

export const LAYOUTS = {
  eigen: m("Eigen indeling"),
  hierarchisch: m("Hiërarchisch"),
  stroom: m("Horizontale stroom"),
  kracht: m("Krachtgestuurd"),
  cirkel: m("Cirkel"),
  raster: m("Raster"),
  groepen: m("Geclusterd"),
} as const satisfies Record<string, Msg>;
export type LayoutKey = keyof typeof LAYOUTS;
export const parseLayout = (value: string | null | undefined): LayoutKey | null => (value && Object.hasOwn(LAYOUTS, value) ? value as LayoutKey : null);

export type XY = { x: number; y: number };
export type LayoutNode = { id: string; sortKey: string; group?: string };
export type LayoutEdge = { source: string; target: string };

export const NODE_W = 200;
export const NODE_H = 64;
const GAP_X = 236, GAP_Y = 118, MAX_PER_ROW = 14;

const byKey = (a: LayoutNode, b: LayoutNode) => (a.group ?? "").localeCompare(b.group ?? "") || a.sortKey.localeCompare(b.sortKey) || a.id.localeCompare(b.id);

/**
 * Lagen via de langste weg vanaf de bronnen. Lussen worden gebroken door terugwijzende lijnen (DFS) te negeren.
 * Daarna twee rondes zwaartepuntsortering om kruisingen te beperken. Losse knooppunten staan onderaan in een raster.
 */
export function hierarchicalLayout(nodes: LayoutNode[], edges: LayoutEdge[], direction: "TB" | "LR" = "TB"): Map<string, XY> {
  const ids = new Set(nodes.map((n) => n.id));
  const sorted = [...nodes].sort(byKey);
  const out = new Map<string, string[]>(), into = new Map<string, string[]>();
  const linked = new Set<string>();
  const unique = new Set<string>();
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target || unique.has(`${e.source}>${e.target}`)) continue;
    unique.add(`${e.source}>${e.target}`);
    out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
    linked.add(e.source); linked.add(e.target);
  }
  // Terugwijzende lijnen vinden met een iteratieve DFS (geen recursie: grote grafen).
  const state = new Map<string, 1 | 2>();
  const back = new Set<string>();
  for (const start of sorted) {
    if (!linked.has(start.id) || state.has(start.id)) continue;
    const stack: [string, number][] = [[start.id, 0]];
    state.set(start.id, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = out.get(top[0]) ?? [];
      if (top[1] < next.length) {
        const n = next[top[1]++];
        const s = state.get(n);
        if (s === 1) back.add(`${top[0]}>${n}`);
        else if (!s) { state.set(n, 1); stack.push([n, 0]); }
      } else { state.set(top[0], 2); stack.pop(); }
    }
  }
  for (const [source, targets] of out) for (const target of targets) if (!back.has(`${source}>${target}`)) into.set(target, [...(into.get(target) ?? []), source]);
  // Langste weg in topologische volgorde (Kahn).
  const indegree = new Map<string, number>();
  for (const id of linked) indegree.set(id, into.get(id)?.length ?? 0);
  const queue = sorted.filter((n) => linked.has(n.id) && !indegree.get(n.id)).map((n) => n.id);
  const layer = new Map<string, number>();
  for (const id of queue) layer.set(id, 0);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const n of out.get(id) ?? []) {
      if (back.has(`${id}>${n}`)) continue;
      layer.set(n, Math.max(layer.get(n) ?? 0, (layer.get(id) ?? 0) + 1));
      indegree.set(n, (indegree.get(n) ?? 1) - 1);
      if (!indegree.get(n)) queue.push(n);
    }
  }
  const layers: string[][] = [];
  for (const n of sorted) if (linked.has(n.id)) (layers[layer.get(n.id) ?? 0] ??= []).push(n.id);
  // Zwaartepunt: volgorde per laag naar het gemiddelde van de buren in de vorige laag, dan terug.
  const order = new Map<string, number>();
  const index = () => layers.forEach((l) => l.forEach((id, i) => order.set(id, i)));
  index();
  const neighbours = (id: string, down: boolean) => (down ? into.get(id) : out.get(id)) ?? [];
  for (let round = 0; round < 2; round++) {
    for (const down of [true, false]) {
      const range = down ? layers.map((_, i) => i).slice(1) : layers.map((_, i) => i).reverse().slice(1);
      for (const i of range) {
        const center = (id: string) => { const list = neighbours(id, down).filter((n) => order.has(n)); return list.length ? list.reduce((s, n) => s + order.get(n)!, 0) / list.length : order.get(id)!; };
        const centers = new Map(layers[i].map((id) => [id, center(id)]));
        layers[i].sort((a, b) => centers.get(a)! - centers.get(b)! || order.get(a)! - order.get(b)!);
        layers[i].forEach((id, k) => order.set(id, k));
      }
    }
  }
  // Brede lagen breken af in rijen; losse knooppunten volgen als raster.
  const rows: string[][] = [];
  for (const l of layers) { if (!l) continue; for (let i = 0; i < l.length; i += MAX_PER_ROW) rows.push(l.slice(i, i + MAX_PER_ROW)); }
  const loose = sorted.filter((n) => !linked.has(n.id)).map((n) => n.id);
  for (let i = 0; i < loose.length; i += MAX_PER_ROW) rows.push(loose.slice(i, i + MAX_PER_ROW));
  const widest = Math.max(1, ...rows.map((r) => r.length));
  const positions = new Map<string, XY>();
  rows.forEach((row, r) => row.forEach((id, i) => {
    const along = (i - (row.length - 1) / 2 + (widest - 1) / 2) * GAP_X;
    positions.set(id, direction === "TB" ? { x: Math.round(along), y: r * GAP_Y } : { x: r * (GAP_X + 40), y: Math.round(along * GAP_Y / GAP_X) });
  }));
  return positions;
}

/**
 * Krachtgestuurd (Fruchterman-Reingold). Begin op een spiraal (gulden hoek), dus deterministisch. Afstoting alleen
 * binnen naburige rastercellen, zodat ook 1000 knooppunten in een fractie van een seconde liggen.
 */
export function forceLayout(nodes: LayoutNode[], edges: LayoutEdge[]): Map<string, XY> {
  const sorted = [...nodes].sort(byKey);
  const n = sorted.length;
  const index = new Map(sorted.map((node, i) => [node.id, i]));
  const k = 170;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) { const r = k * 0.6 * Math.sqrt(i + 1), a = i * 2.39996; xs[i] = r * Math.cos(a); ys[i] = r * Math.sin(a); }
  const links = edges.map((e) => [index.get(e.source), index.get(e.target)] as const).filter((l): l is readonly [number, number] => l[0] !== undefined && l[1] !== undefined && l[0] !== l[1]);
  const iterations = n <= 150 ? 260 : n <= 500 ? 120 : 60;
  const cell = k * 2.5;
  const dx = new Float64Array(n), dy = new Float64Array(n);
  let temperature = k * 2;
  for (let it = 0; it < iterations; it++) {
    dx.fill(0); dy.fill(0);
    const grid = new Map<string, number[]>();
    for (let i = 0; i < n; i++) { const key = `${Math.floor(xs[i] / cell)},${Math.floor(ys[i] / cell)}`; (grid.get(key) ?? grid.set(key, []).get(key)!).push(i); }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(xs[i] / cell), cy = Math.floor(ys[i] / cell);
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) for (const j of grid.get(`${gx},${gy}`) ?? []) {
        if (j <= i) continue;
        let ddx = xs[i] - xs[j], ddy = ys[i] - ys[j];
        let d2 = ddx * ddx + ddy * ddy;
        if (d2 < 0.01) { ddx = 0.1 * ((i % 7) - 3); ddy = 0.1 * ((j % 5) - 2); d2 = ddx * ddx + ddy * ddy + 0.01; }
        const force = (k * k) / d2;
        dx[i] += ddx * force; dy[i] += ddy * force; dx[j] -= ddx * force; dy[j] -= ddy * force;
      }
    }
    for (const [a, b] of links) {
      const ddx = xs[a] - xs[b], ddy = ys[a] - ys[b];
      const d = Math.sqrt(ddx * ddx + ddy * ddy) || 0.01;
      const force = d / k;
      dx[a] -= ddx * force; dy[a] -= ddy * force; dx[b] += ddx * force; dy[b] += ddy * force;
    }
    for (let i = 0; i < n; i++) {
      // Lichte zwaartekracht naar het midden houdt losse delen bij elkaar.
      dx[i] -= xs[i] * 0.01; dy[i] -= ys[i] * 0.01;
      const d = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) || 1;
      const step = Math.min(d, temperature);
      xs[i] += (dx[i] / d) * step; ys[i] += (dy[i] / d) * step;
    }
    temperature = Math.max(2, temperature * 0.96);
  }
  return normalise(sorted.map((node, i) => [node.id, { x: xs[i] * 1.25, y: ys[i] * 0.8 }]));
}

/** Cirkel: op volgorde van groep en naam; boven 48 knooppunten in ringen. */
export function circularLayout(nodes: LayoutNode[]): Map<string, XY> {
  const sorted = [...nodes].sort(byKey);
  const positions: [string, XY][] = [];
  let start = 0, ring = 0;
  while (start < sorted.length) {
    const size = Math.min(48 + ring * 16, sorted.length - start);
    const radius = Math.max(220, (size * GAP_X * 0.95) / (2 * Math.PI)) + ring * 160;
    for (let i = 0; i < size; i++) {
      const angle = (i / size) * 2 * Math.PI - Math.PI / 2;
      positions.push([sorted[start + i].id, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) * 0.72 }]);
    }
    start += size; ring += 1;
  }
  return normalise(positions);
}

/** Raster: op volgorde van groep en naam, ongeveer in de verhouding van een breed scherm. */
export function gridLayout(nodes: LayoutNode[]): Map<string, XY> {
  const sorted = [...nodes].sort(byKey);
  const columns = Math.max(1, Math.ceil(Math.sqrt(sorted.length * 1.8)));
  return new Map(sorted.map((n, i) => [n.id, { x: (i % columns) * GAP_X, y: Math.floor(i / columns) * (GAP_Y - 18) }]));
}

function normalise(entries: [string, XY][]): Map<string, XY> {
  const minX = Math.min(0, ...entries.map(([, p]) => p.x)), minY = Math.min(0, ...entries.map(([, p]) => p.y));
  return new Map(entries.map(([id, p]) => [id, { x: Math.round(p.x - minX), y: Math.round(p.y - minY) }]));
}

/**
 * Geclusterd: één kolom (of meer bij grote groepen) per groep, met een kop. Groepen alfabetisch, `last` achteraan
 * (de "Geen …"-groepen). Een ingeklapte groep is één knooppunt in zijn eigen kolom.
 */
export function clusteredLayout(nodes: (LayoutNode & { group: string })[], last: Set<string>, locale: string) {
  const COLUMN = 240, ROW = 88, HEADER = 48, MAX_ROWS = 10, GAP = 40;
  const groups = new Map<string, LayoutNode[]>();
  for (const n of nodes) groups.set(n.group, [...(groups.get(n.group) ?? []), n]);
  const keys = [...groups.keys()].sort((a, b) => Number(last.has(a)) - Number(last.has(b)) || a.localeCompare(b, locale, { numeric: true }));
  const positions = new Map<string, XY>();
  let x = 0;
  const headers = keys.map((key) => {
    const members = groups.get(key)!.slice().sort((a, b) => a.sortKey.localeCompare(b.sortKey, locale));
    const columns = Math.max(1, Math.ceil(members.length / MAX_ROWS));
    members.forEach((n, i) => positions.set(n.id, { x: x + Math.floor(i / MAX_ROWS) * COLUMN, y: HEADER + (i % MAX_ROWS) * ROW }));
    const header = { key, count: members.length, x, y: 0, width: columns * COLUMN - 20 };
    x += columns * COLUMN + GAP;
    return header;
  });
  return { positions, headers };
}

export function computeLayout(layout: Exclude<LayoutKey, "eigen" | "groepen">, nodes: LayoutNode[], edges: LayoutEdge[]): Map<string, XY> {
  if (layout === "hierarchisch") return hierarchicalLayout(nodes, edges, "TB");
  if (layout === "stroom") return hierarchicalLayout(nodes, edges, "LR");
  if (layout === "kracht") return forceLayout(nodes, edges);
  if (layout === "cirkel") return circularLayout(nodes);
  return gridLayout(nodes);
}
