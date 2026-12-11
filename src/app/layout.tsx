import type { Metadata } from "next";
import { headers } from "next/headers";
import { themeInitScript } from "@/lib/theme";
import { currentThemeMode } from "@/lib/theme-server";
import "./globals.css";

export const metadata: Metadata = { title: "NEXORA", description: "Overzicht en beheer van je IT-omgeving" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // De CSP-nonce verschilt per verzoek (middleware.ts); daardoor rendert elke pagina dynamisch.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // Licht en Donker staan al in de HTML; bij Systeem beslist het initscript vóór de eerste paint.
  const mode = await currentThemeMode();
  return (
    <html lang="nl" data-mode={mode} className={mode === "dark" ? "dark" : undefined} suppressHydrationWarning>
      <head>
        {/* De browser verbergt het nonce-attribuut na het laden; zonder deze vlag meldt React ten onrechte een verschil. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
