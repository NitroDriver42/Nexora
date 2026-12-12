import Link from "next/link";
import type { Role } from "@/lib/types";
import { canEdit } from "@/lib/types";
import { getT } from "@/lib/i18n/server";

/**
 * Lege productieomgeving (master prompt §6.4): een correcte toestand, geen fout en geen nepcijfers.
 * Toont alleen acties die echt bestaan.
 */
export default async function EmptyProduction({ role }: { role: Role }) {
  const t = await getT();
  const actions = [
    { href: "/infrastructure/discovery", title: t("Apparaat aansluiten"), text: t("Kies het soort apparaat en sluit het aan met de Windows-agent of via de API.") },
    { href: "/infrastructure/discovery#handmatig", title: t("Handmatig toevoegen"), text: t("Registreer hardware met serienummer, IP- en MAC-adres, of voeg een IT-component toe.") },
    { href: "/infrastructure/network-scan", title: t("Netwerk doorzoeken"), text: t("Laat een computer met de agent apparaten zoeken in de subnetten die je toestaat.") },
  ];
  return (
    <section className="card empty-production" aria-labelledby="empty-production-title">
      <h2 id="empty-production-title">{t("Nog geen apparaten aangesloten")}</h2>
      <p className="text-sm text-mu">
        {t("De productieomgeving toont alleen echte apparaten. Er zijn er nog geen, dus er zijn ook geen cijfers.")}{" "}
        {t("Wil je eerst rondkijken? Kies")} <b>{t("Demo")}</b> {t("bovenaan.")}
      </p>
      <ul className="empty-actions">
        {actions.map((action) => (
          <li key={action.title}>
            <Link href={action.href} className="empty-action">
              <b>{action.title}</b><span>{action.text}</span>
            </Link>
          </li>
        ))}
      </ul>
      {!canEdit(role) && <p className="text-xs text-mu">{t("Je hebt alleen leesrechten. Vraag een beheerder of engineer om apparaten aan te sluiten.")}</p>}
    </section>
  );
}
