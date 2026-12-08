export type Edge = { component_id: string; depends_on_id: string };

/** Alle componenten die direct of indirect afhankelijk zijn van `id` (wat valt mee bij uitval). */
export function impactOf(deps: Edge[], id: string): string[] {
  const users = new Map<string, string[]>();
  for (const d of deps) users.set(d.depends_on_id, [...(users.get(d.depends_on_id) ?? []), d.component_id]);
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length) {
    for (const u of users.get(stack.pop()!) ?? []) if (u !== id && !seen.has(u)) { seen.add(u); stack.push(u); }
  }
  return [...seen];
}

const COLUMN: Record<string, number> = { application: 0, server: 1, database: 2, cloud_service: 2 };

/** Standaardpositie voor componenten die nog nooit zijn versleept. */
export function defaultPositions(items: { id: string; type: string; pos_x: number | null; pos_y: number | null }[]) {
  const rows: Record<number, number> = {};
  const out: Record<string, { x: number; y: number }> = {};
  for (const c of items) {
    if (c.pos_x != null && c.pos_y != null) { out[c.id] = { x: c.pos_x, y: c.pos_y }; continue; }
    const col = COLUMN[c.type] ?? 3;
    out[c.id] = { x: col * 260, y: (rows[col] = (rows[col] ?? -1) + 1) * 90 };
  }
  return out;
}
