"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import { useLive } from "@/components/useLive";
import type { LiveState } from "@/lib/live";
import type { Msg } from "@/lib/i18n";
import { useT } from "@/components/I18nProvider";

const GROUPS: [Msg | null, [string, Msg, IconName][]][] = [
  [null, [["/dashboard", "Overzicht", "overview"]]],
  ["Infrastructuur", [["/infrastructure", "Infrastructuur", "server"], ["/topology", "Topologie", "topology"]]],
  ["Opvolging", [["/alerts", "Alerts", "bell"], ["/risks", "Risico's", "shield"], ["/automation", "Automatisering", "automation"]]],
  ["Inzicht", [["/assistant", "AI-assistent", "chat"], ["/audit", "Auditlog", "audit"]]],
  ["Beheer", [["/access", "Toegang", "users"], ["/integrations", "Integraties", "key"], ["/settings", "Instellingen", "settings"]]],
];

export default function Nav({ orgId, live }: { orgId: string; live: LiveState }) {
  const path = usePathname();
  const t = useT();
  const { counts, announcement } = useLive(orgId, live, t);
  return (
    <nav aria-label={t("Hoofdnavigatie")} className="contents">
      {GROUPS.map(([heading, items]) => (
        <section key={heading ?? "start"} className="nav-group" aria-label={heading ? t(heading) : t("Start")}>
          {heading && <h2 className="nav-heading">{t(heading)}</h2>}
          {items.map(([href, label, icon]) => {
            const active = path === href || path.startsWith(`${href}/`);
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className="nav-link"><Icon name={icon} />{t(label)}{href === "/alerts" && counts.alerts > 0 && <span className={`nav-count ${counts.critical ? "is-critical" : ""}`}>{counts.alerts > 99 ? "99+" : counts.alerts}<span className="sr-only"> {t("actief")}{counts.critical ? `, ${t("{n} kritiek", { n: counts.critical })}` : ""}</span></span>}</Link>;
          })}
        </section>
      ))}
      <span className="sr-only" aria-live="polite">{announcement}</span>
    </nav>
  );
}
