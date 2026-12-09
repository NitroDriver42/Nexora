import Link from "next/link";
import type { Role } from "@/lib/types";
import { canEdit } from "@/lib/types";

/**
 * Lege productieomgeving (master prompt §6.4): een correcte toestand, geen fout en geen nepcijfers.
 * Toont alleen acties die echt bestaan; netwerkbronnen koppelen komt in een latere fase.
 */
export default function EmptyProduction({ role }: { role: Role }) {
  const actions = [
    { href: "/infrastructure/discovery", title: "Apparaat aansluiten", text: "Scan dit Windows-apparaat met de lokale agent en sla de hardware op." },
    { href: "/infrastructure/discovery", title: "Agent registreren", text: "Bekijk geregistreerde agents en zet hun toegang aan of uit." },
    { href: "/infrastructure/discovery#handmatig", title: "Handmatig toevoegen", text: "Registreer hardware met serienummer, IP- en MAC-adres, of voeg een IT-component toe." },
  ];
  return (
    <section className="card empty-production" aria-labelledby="empty-production-title">
      <h2 id="empty-production-title">Nog geen apparaten aangesloten</h2>
      <p className="text-sm text-mu">
        De productieomgeving toont alleen echte apparaten. Er zijn er nog geen, dus er zijn ook geen cijfers.
        Wil je eerst rondkijken? Kies <b>Demo</b> bovenaan.
      </p>
      <ul className="empty-actions">
        {actions.map((action) => (
          <li key={action.title}>
            <Link href={action.href} className="empty-action">
              <b>{action.title}</b><span>{action.text}</span>
            </Link>
          </li>
        ))}
        <li>
          <div className="empty-action is-unavailable" aria-disabled="true">
            <b>Netwerkbron koppelen</b><span>Nog niet beschikbaar: koppelingen met netwerkapparatuur en API&apos;s komen in een latere versie.</span>
          </div>
        </li>
      </ul>
      {!canEdit(role) && <p className="text-xs text-mu">Je hebt alleen leesrechten. Vraag een beheerder of engineer om apparaten aan te sluiten.</p>}
    </section>
  );
}
