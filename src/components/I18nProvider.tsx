"use client";

import { createContext, useContext, type ReactNode } from "react";
import { translator, type Locale, type T } from "@/lib/i18n";

const LocaleContext = createContext<Locale>("nl");

/** Geeft de taal van de server door aan clientcomponenten (root layout). */
export default function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

/** Vertaalfunctie voor clientcomponenten. */
export function useT(): T {
  return translator(useContext(LocaleContext));
}
