"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { deviceHardwareHref, deviceHref } from "@/lib/routes";

export default function DeviceTabs({ id, hasHardware }: { id: string; hasHardware: boolean }) {
  const pathname = usePathname();
  const tabs: [string, string][] = [[deviceHref(id), "Overzicht"], [deviceHardwareHref(id), hasHardware ? "Hardware" : "Hardware (geen gegevens)"]];
  return <nav className="hardware-tabs" aria-label="Onderdelen van het apparaat">
    {tabs.map(([href, label]) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}
    <Link href={`/topology?focus=${id}`}>In topologie</Link>
  </nav>;
}
