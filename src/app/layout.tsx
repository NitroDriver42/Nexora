import type { Metadata } from "next";
import { themeInitScript } from "@/lib/theme";
import ThemeBootstrap from "@/components/ThemeBootstrap";
import "./globals.css";

export const metadata: Metadata = { title: "NEXORA", description: "IT Intelligence Platform" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl" data-skin="aero" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body><ThemeBootstrap />{children}</body>
    </html>
  );
}
