// Geen statische import van next/headers: dit bestand wordt ook in src/instrumentation.ts geladen.

type Level = "info" | "warn" | "error";
type Fields = Record<string, string | number | boolean | null | undefined>;

/** Alleen herkenbare velden van een fout; nooit invoer, tokens of volledige rijen. */
export function describeError(error: unknown): Fields {
  if (error && typeof error === "object") {
    const e = error as { name?: unknown; code?: unknown; message?: unknown; digest?: unknown };
    return {
      error_name: typeof e.name === "string" ? e.name : undefined,
      error_code: typeof e.code === "string" ? e.code : undefined,
      error_message: typeof e.message === "string" ? e.message.slice(0, 500) : undefined,
      error_digest: typeof e.digest === "string" ? e.digest : undefined,
    };
  }
  return { error_message: String(error).slice(0, 500) };
}

export function formatLog(level: Level, event: string, fields: Fields = {}, now = new Date()): string {
  const clean = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
  return JSON.stringify({ ts: now.toISOString(), level, event, ...clean });
}

export function writeLog(level: Level, event: string, fields: Fields = {}) {
  const line = formatLog(level, event, fields);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

/** Request-id uit de middleware; buiten een request (bijv. tijdens de build) leeg. */
export async function currentRequestId(): Promise<string | undefined> {
  try {
    const { headers } = await import("next/headers");
    return (await headers()).get("x-request-id") ?? undefined;
  } catch { return undefined; }
}

export async function logError(event: string, error: unknown, fields: Fields = {}) {
  writeLog("error", event, { request_id: await currentRequestId(), ...describeError(error), ...fields });
}
