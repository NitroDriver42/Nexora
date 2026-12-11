/** Postgres kan het teken NUL niet opslaan. Apparaten sturen het soms mee; zonder deze stap faalt het hele bericht. */
const withoutNul = (_key: string, value: unknown) => typeof value === "string" ? value.replaceAll("\u0000", "") : value;

/** Leest een JSON-body met een harde bovengrens, ook als Content-Length ontbreekt of liegt. */
export async function readJsonBody(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 | 415; error: string }> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type)) return { ok: false, status: 415, error: "Gebruik Content-Type: application/json." };
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return { ok: false, status: 413, error: `Body is groter dan ${maxBytes} bytes.` };
  if (!request.body) return { ok: false, status: 400, error: "Lege body." };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return { ok: false, status: 413, error: `Body is groter dan ${maxBytes} bytes.` }; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes), withoutNul) };
  } catch {
    return { ok: false, status: 400, error: "Body is geen geldige JSON (UTF-8)." };
  }
}
