import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n/server";
import type { Vars } from "@/lib/i18n";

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

/**
 * Terug naar het formulier met een foutmelding. Een bekende sleutel (gemarkeerd met m) wordt vertaald naar de taal van de
 * gebruiker; andere tekst (bijvoorbeeld een melding uit de database) blijft zoals hij is.
 */
export async function flashError(message: string, vars?: Vars): Promise<never> {
  message = (await getT()).loose(message, vars);
  const target = await refererPath("/dashboard");
  const separator = target.includes("?") ? "&" : "?";
  redirect(`${target}${separator}fout=${encodeURIComponent(message.slice(0, 240))}`);
}

