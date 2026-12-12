"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { m } from "@/lib/i18n";
import { useT } from "@/components/I18nProvider";

// Topologie staat zelfstandig in de hoofdnavigatie (master prompt §7); Hardware zit in de inventaris.
const SECTIONS = [
  ["/infrastructure", m("Overzicht")],
  ["/infrastructure/environment", m("Inventaris")],
  ["/infrastructure/software", m("Software")],
  ["/infrastructure/network", m("Netwerk")],
  ["/infrastructure/monitoring", m("Monitoring")],
  ["/infrastructure/discovery", m("Apparaat aansluiten")],
  ["/infrastructure/network-scan", m("Netwerkdetectie")],
  ["/infrastructure/history", m("Geschiedenis")],
] as const;

export default function InfrastructureTabs() {
  const pathname = usePathname();
  const t = useT();
  return (
    <nav className="hardware-tabs" aria-label={t("Onderdelen van infrastructuur")}>
      {SECTIONS.map(([href, label]) => {
        const active = pathname === href || (href !== "/infrastructure" && pathname.startsWith(`${href}/`));
        return <Link href={href} key={href} aria-current={active ? "page" : undefined}>{t(label)}</Link>;
      })}
    </nav>
  );
}
