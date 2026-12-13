"use client";

import { removeMember } from "../actions";
import { useHydrated } from "@/components/useHydrated";
import { useT } from "@/components/I18nProvider";

export default function RemoveMemberButton({ userId, name, disabled }: { userId: string; name: string; disabled: boolean }) {
  // Zonder JavaScript zou het formulier zonder bevestiging verzenden.
  const t = useT();
  const ready = useHydrated();
  return <form action={removeMember} onSubmit={(event) => {
    if (!window.confirm(t("Toegang van {name} tot deze organisatie intrekken?", { name }))) event.preventDefault();
  }}>
    <input type="hidden" name="user_id" value={userId} />
    <button type="submit" className="btn text-da" disabled={disabled || !ready} title={disabled ? t("Je kunt jezelf of de laatste beheerder niet verwijderen.") : undefined}>
      {t("Toegang intrekken")}
    </button>
  </form>;
}
