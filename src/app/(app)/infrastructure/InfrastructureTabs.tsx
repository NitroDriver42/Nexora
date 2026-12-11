"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Topologie staat zelfstandig in de hoofdnavigatie (master prompt §7); Hardware zit in de inventaris.
const SECTIONS = [
  ["/infrastructure", "Overzicht"],
  ["/infrastructure/environment", "Inventaris"],
  ["/infrastructure/software", "Software"],
  ["/infrastructure/network", "Netwerk"],
  ["/infrastructure/monitoring", "Monitoring"],
  ["/infrastructure/discovery", "Apparaat aansluiten"],
  ["/infrastructure/network-scan", "Netwerkdetectie"],
  ["/infrastructure/history", "Geschiedenis"],
] as const;

export default function InfrastructureTabs() {
  const pathname = usePathname();
  return (
    <nav className="hardware-tabs" aria-label="Onderdelen van infrastructuur">
      {SECTIONS.map(([href, label]) => {
        const active = pathname === href || (href !== "/infrastructure" && pathname.startsWith(`${href}/`));
        return <Link href={href} key={href} aria-current={active ? "page" : undefined}>{label}</Link>;
      })}
    </nav>
  );
}
