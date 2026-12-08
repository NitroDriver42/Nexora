"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import InfraIcon from "@/components/InfraIcon";


const GROUPS: [string, [string, string][]][] = [
  ["Overzicht", [["/dashboard", "Dashboard"]]],
  ["Infrastructuur", [["/infrastructure", "IT Infrastructure"], ["/topology", "Topology"]]],
  ["Operations", [["/automation", "Automatisering"], ["/risks", "Risico's"]]],
  ["Inzichten", [["/assistant", "AI Assistant"], ["/audit", "Auditlog"]]],
  ["Beheer", [["/access", "Toegang"], ["/settings", "Instellingen"]]],
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Hoofdnavigatie" className="flex gap-3 overflow-x-auto border-b border-ln bg-sf px-3 py-2 md:flex-col md:gap-0 md:overflow-y-auto md:border-b-0 md:border-r md:p-3">
      {GROUPS.map(([heading, items]) => (
        <section key={heading} className="nav-group">
          <h2 className="nav-heading">{heading}</h2>
          {items.map(([href, label]) => {
            const active = path === href || path.startsWith(`${href}/`);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={`flex items-center whitespace-nowrap rounded-md px-3 py-2 text-sm ${active ? "bg-acs font-bold text-ac" : "text-mu hover:bg-bg hover:text-ink"}`}>
              {href === "/infrastructure" && <InfraIcon type="server" className="mr-2 h-4 w-4" />}
              {href === "/topology" && <InfraIcon type="network" className="mr-2 h-4 w-4" />}
              {label}
            </Link>;
          })}
        </section>
      ))}
    </nav>
  );
}

