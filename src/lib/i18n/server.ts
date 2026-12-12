import { cookies } from "next/headers";
import { cache } from "react";
import { LOCALE_COOKIE, parseLocale, translator, type Locale, type T } from "@/lib/i18n";

/** De taal voor dit verzoek (cookie); zonder keuze Nederlands. */
export const currentLocale = cache(async (): Promise<Locale> => parseLocale((await cookies()).get(LOCALE_COOKIE)?.value));

/** Vertaalfunctie voor servercomponenten, server-acties en route handlers. */
export async function getT(): Promise<T> {
  return translator(await currentLocale());
}
