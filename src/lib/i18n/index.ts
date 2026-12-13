/**
 * Taal van de interface (ADR 0021): Nederlands (bron en standaard) of Engels.
 * De Nederlandse tekst is zelf de sleutel; het Engelse woordenboek bevat voor elke sleutel een vertaling.
 * `t("…")` accepteert alleen teksten die in het woordenboek staan, dus TypeScript meldt een ontbrekende vertaling.
 * De keuze staat per gebruiker in profiles.locale en, voor het renderen, in het cookie LOCALE_COOKIE.
 * Heeft één Nederlandse tekst per plek een andere Engelse vertaling nodig, dan krijgt de sleutel een context:
 * "Bevestigen§alert". Het Nederlands toont alles vóór het §-teken.
 */
import { en } from "./en";

export const LOCALES = ["nl", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_COOKIE = "nexora_locale";
/** Elke taal in haar eigen taal, zodat iemand die de andere taal niet leest haar toch herkent. */
export const LOCALE_LABELS: Record<Locale, string> = { nl: "Nederlands", en: "English" };
/** Een jaar; het cookie bevat alleen de taalcode. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function parseLocale(value: unknown): Locale {
  return value === "en" ? "en" : "nl";
}

export type Msg = keyof typeof en;
export type Vars = Record<string, string | number>;

/** Markeert een tekst als vertaalbare sleutel zonder hem te vertalen (constanten, zod-meldingen). */
export const m = <K extends Msg>(key: K): K => key;

/** Is deze tekst een bekende sleutel? */
export const isMsg = (text: string): text is Msg => Object.hasOwn(en, text);

export type T = {
  (key: Msg, vars?: Vars): string;
  /** Voor tekst die al een sleutel kan zijn (een foutmelding uit de URL of uit een actie); onbekende tekst blijft zoals hij is. */
  loose(text: string, vars?: Vars): string;
  /** Getal met `{n}` in de tekst, enkelvoud of meervoud. */
  plural(n: number, one: Msg, many: Msg, vars?: Vars): string;
  locale: Locale;
  /** BCP 47-code voor Intl. */
  intl: string;
  num(value: number, options?: Intl.NumberFormatOptions): string;
  /** Datum en tijd (toLocaleString). */
  dateTime(at: string | number | Date, options?: Intl.DateTimeFormatOptions): string;
  /** Alleen de datum (toLocaleDateString). */
  date(at: string | number | Date, options?: Intl.DateTimeFormatOptions): string;
  /** Alleen de tijd (toLocaleTimeString). */
  time(at: string | number | Date, options?: Intl.DateTimeFormatOptions): string;
};

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : match)) : text);

/** De Nederlandse tekst zonder context. */
export const bare = (key: string) => { const at = key.indexOf("§"); return at < 0 ? key : key.slice(0, at); };

const cache = new Map<Locale, T>();

export function translator(locale: Locale): T {
  const known = cache.get(locale);
  if (known) return known;
  const intl = locale === "en" ? "en-GB" : "nl-NL";
  const num = (value: number, options?: Intl.NumberFormatOptions) => value.toLocaleString(intl, options);
  const text = (key: string) => (locale === "en" && isMsg(key) ? en[key] : bare(key));
  const t = ((key: Msg, vars?: Vars) => fill(text(key), vars)) as T;
  t.loose = (value, vars) => fill(text(value), vars);
  t.plural = (n, one, many, vars) => fill(text(n === 1 ? one : many), { ...vars, n: num(n) });
  t.locale = locale;
  t.intl = intl;
  t.num = num;
  t.dateTime = (at, options) => new Date(at).toLocaleString(intl, options);
  t.date = (at, options) => new Date(at).toLocaleDateString(intl, options);
  t.time = (at, options) => new Date(at).toLocaleTimeString(intl, options);
  cache.set(locale, t);
  return t;
}
