"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  ["/alerts", "Alerts"],
  ["/alerts/rules", "Regels"],
  ["/alerts/maintenance", "Onderhoud"],
] as const;

export default function AlertsTabs() {
  const pathname = usePathname();
  return (
    <nav className="hardware-tabs" aria-label="Onderdelen van alerts">
      {SECTIONS.map(([href, label]) => {
        const active = href === "/alerts" ? pathname === href || /^\/alerts\/[0-9a-f-]{36}$/i.test(pathname) : pathname.startsWith(href);
        return <Link href={href} key={href} aria-current={active ? "page" : undefined}>{label}</Link>;
      })}
    </nav>
  );
}
