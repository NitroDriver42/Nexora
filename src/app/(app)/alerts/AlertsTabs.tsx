"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/I18nProvider";
import { m } from "@/lib/i18n";

const SECTIONS = [
  ["/alerts", m("Alerts")],
  ["/alerts/rules", m("Regels")],
  ["/alerts/maintenance", m("Onderhoud")],
] as const;

export default function AlertsTabs() {
  const t = useT();
  const pathname = usePathname();
  return (
    <nav className="hardware-tabs" aria-label={t("Onderdelen van alerts")}>
      {SECTIONS.map(([href, label]) => {
        const active = href === "/alerts" ? pathname === href || /^\/alerts\/[0-9a-f-]{36}$/i.test(pathname) : pathname.startsWith(href);
        return <Link href={href} key={href} aria-current={active ? "page" : undefined}>{t(label)}</Link>;
      })}
    </nav>
  );
}
