import type { Metadata } from "next";
import { headers } from "next/headers";
import { themeClass, themeInitScript } from "@/lib/theme";
import AeroDefs from "@/components/AeroDefs";
import { currentThemeMode } from "@/lib/theme-server";
import { currentLocale, getT } from "@/lib/i18n/server";
import I18nProvider from "@/components/I18nProvider";
import RouteLoader from "@/components/RouteLoader";
import { Suspense } from "react";
// IBM Plex, meegeleverd via @fontsource (OFL-1.1): geen verzoeken naar een externe dienst (ADR 0018).
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: "NEXORA", description: t("Overzicht en beheer van je IT-omgeving") };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // De CSP-nonce verschilt per verzoek (middleware.ts); daardoor rendert elke pagina dynamisch.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // Licht, Donker en Vista staan al in de HTML; bij Systeem beslist het initscript vóór de eerste paint.
  const mode = await currentThemeMode();
  const locale = await currentLocale();
  return (
    <html lang={locale} data-mode={mode} className={themeClass(mode)} suppressHydrationWarning>
      <head>
        {/* De browser verbergt het nonce-attribuut na het laden; zonder deze vlag meldt React ten onrechte een verschil. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body><AeroDefs /><I18nProvider locale={locale}>{children}<Suspense fallback={null}><RouteLoader /></Suspense></I18nProvider></body>
    </html>
  );
}
