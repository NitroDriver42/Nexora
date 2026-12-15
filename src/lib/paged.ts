/**
 * PostgREST geeft per verzoek hoogstens `max_rows` rijen (1000, `supabase/config.toml`; online dezelfde standaard) en
 * kapt de rest zonder melding af (RISKS R3). `allPages` haalt een lijst in blokken op tot alles binnen is, of tot
 * `limit`. De vraag moet een vaste volgorde hebben (`.order(…)` op een unieke sleutel), anders kan een rij tussen twee
 * blokken verschuiven. `capped` zegt of de grens bereikt is, zodat de pagina dat kan melden in plaats van te zwijgen.
 */
export const PAGE_ROWS = 1000;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

export async function allPages<T>(page: (from: number, to: number) => PageResult<T>, limit = 20_000): Promise<{ data: T[]; error: unknown; capped: boolean }> {
  const data: T[] = [];
  for (let from = 0; from < limit; from += PAGE_ROWS) {
    const size = Math.min(PAGE_ROWS, limit - from);
    const result = await page(from, from + size - 1);
    if (result.error) return { data, error: result.error, capped: false };
    const rows = result.data ?? [];
    data.push(...rows);
    if (rows.length < size) return { data, error: null, capped: false };
  }
  return { data, error: null, capped: true };
}
