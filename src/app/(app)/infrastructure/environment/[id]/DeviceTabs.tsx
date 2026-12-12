"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { deviceHardwareHref, deviceHref } from "@/lib/routes";
import { useT } from "@/components/I18nProvider";

export default function DeviceTabs({ id, hasHardware }: { id: string; hasHardware: boolean }) {
  const pathname = usePathname();
  const t = useT();
  const tabs: [string, string][] = [[deviceHref(id), t("Overzicht")], [deviceHardwareHref(id), hasHardware ? t("Hardware") : t("Hardware (geen gegevens)")]];
  return <nav className="hardware-tabs" aria-label={t("Onderdelen van het apparaat")}>
    {tabs.map(([href, label]) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>)}
    <Link href={`/topology?focus=${id}`}>{t("In topologie")}</Link>
  </nav>;
}
