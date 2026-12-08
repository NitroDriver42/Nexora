import type { Metadata } from "next";
import { headers } from "next/headers";
import { themeInitScript } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = { title: "NEXORA", description: "IT Intelligence Platform" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // De CSP-nonce verschilt per verzoek (middleware.ts); daardoor rendert elke pagina dynamisch.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="nl" data-skin="aero" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
