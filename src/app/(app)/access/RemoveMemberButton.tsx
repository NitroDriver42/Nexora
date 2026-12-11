"use client";

import { removeMember } from "../actions";
import { useHydrated } from "@/components/useHydrated";

export default function RemoveMemberButton({ userId, name, disabled }: { userId: string; name: string; disabled: boolean }) {
  // Zonder JavaScript zou het formulier zonder bevestiging verzenden.
  const ready = useHydrated();
  return <form action={removeMember} onSubmit={(event) => {
    if (!window.confirm(`Toegang van ${name} tot deze organisatie intrekken?`)) event.preventDefault();
  }}>
    <input type="hidden" name="user_id" value={userId} />
    <button type="submit" className="btn text-da" disabled={disabled || !ready} title={disabled ? "Je kunt jezelf of de laatste beheerder niet verwijderen." : undefined}>
      Toegang intrekken
    </button>
  </form>;
}
