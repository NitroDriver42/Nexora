"use client";

import { removeMember } from "../actions";
import { useHydrated } from "@/components/useHydrated";
import { useT } from "@/components/I18nProvider";

/** invited: de persoon heeft nog nooit ingelogd; intrekken verwijdert dan ook het ongebruikte account (ADR 0023). */
export default function RemoveMemberButton({ userId, name, disabled, invited = false }: { userId: string; name: string; disabled: boolean; invited?: boolean }) {
  // Zonder JavaScript zou het formulier zonder bevestiging verzenden.
  const t = useT();
  const ready = useHydrated();
  return <form action={removeMember} onSubmit={(event) => {
    const question = invited ? t("Uitnodiging voor {name} intrekken? Het account is nog nooit gebruikt en wordt verwijderd.", { name }) : t("Toegang van {name} tot deze organisatie intrekken?", { name });
    if (!window.confirm(question)) event.preventDefault();
  }}>
    <input type="hidden" name="user_id" value={userId} />
    <button type="submit" className="btn text-da" disabled={disabled || !ready} title={disabled ? t("Je kunt jezelf of de laatste beheerder niet verwijderen.") : undefined}>
      {invited ? t("Uitnodiging intrekken") : t("Toegang intrekken")}
    </button>
  </form>;
}
