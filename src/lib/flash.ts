import { headers } from "next/headers";
import { redirect } from "next/navigation";

/** Pad van de pagina waar het formulier vandaan kwam (alleen dezelfde host), zonder een oude foutmelding. */
async function refererPath(fallback: string) {
  const h = await headers();
  const referer = h.get("referer");
  const host = h.get("host");
  if (!referer) return fallback;
  try {
    const url = new URL(referer);
    if (host && url.host !== host) return fallback;
    url.searchParams.delete("fout");
    return `${url.pathname}${url.search}`;
  } catch {
    return fallback;
  }
}

export async function flashError(message: string): Promise<never> {
  const target = await refererPath("/dashboard");
  const separator = target.includes("?") ? "&" : "?";
  redirect(`${target}${separator}fout=${encodeURIComponent(message.slice(0, 240))}`);
}

