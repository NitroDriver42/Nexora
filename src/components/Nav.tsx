"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";

const GROUPS: [string | null, [string, string, IconName][]][] = [
  [null, [["/dashboard", "Overzicht", "overview"]]],
  ["Infrastructuur", [["/infrastructure", "Infrastructuur", "server"], ["/topology", "Topologie", "topology"]]],
  ["Opvolging", [["/alerts", "Alerts", "bell"], ["/risks", "Risico's", "shield"], ["/automation", "Automatisering", "automation"]]],
  ["Inzicht", [["/assistant", "AI-assistent", "chat"], ["/audit", "Auditlog", "audit"]]],
  ["Beheer", [["/access", "Toegang", "users"], ["/integrations", "Integraties", "key"], ["/settings", "Instellingen", "settings"]]],
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Hoofdnavigatie" className="contents">
      {GROUPS.map(([heading, items]) => (
        <section key={heading ?? "start"} className="nav-group" aria-label={heading ?? "Start"}>
          {heading && <h2 className="nav-heading">{heading}</h2>}
          {items.map(([href, label, icon]) => {
            const active = path === href || path.startsWith(`${href}/`);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className="nav-link"><Icon name={icon} />{label}</Link>;
          })}
        </section>
      ))}
    </nav>
  );
}
