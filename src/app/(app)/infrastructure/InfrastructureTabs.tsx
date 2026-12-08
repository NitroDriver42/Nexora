"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  ["/infrastructure", "Overview"],
  ["/infrastructure/hardware", "Hardware"],
  ["/infrastructure/discovery", "Discovery & Agents"],
  ["/infrastructure/software", "Software"],
  ["/infrastructure/environment", "IT Environment"],
  ["/infrastructure/network", "Network"],
  ["/infrastructure/topology", "Topology"],
  ["/infrastructure/monitoring", "Monitoring"],
  ["/infrastructure/history", "History"],
] as const;

export default function InfrastructureTabs() {
  const pathname = usePathname();
  return (
    <nav className="hardware-tabs" aria-label="IT Infrastructure">
      {SECTIONS.map(([href, label]) => {
        const active = pathname === href || (href !== "/infrastructure" && pathname.startsWith(`${href}/`));
        return (
          <Link href={href} key={href} aria-current={active ? "page" : undefined}
            className={active ? "bg-acs font-bold text-ac" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
