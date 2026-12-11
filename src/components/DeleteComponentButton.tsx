"use client";

import { useHydrated } from "./useHydrated";

type Props = {
  id: string;
  name: string;
  deleteAction: (formData: FormData) => Promise<void>;
  compact?: boolean;
};

export default function DeleteComponentButton({ id, name, deleteAction, compact = false }: Props) {
  // Zonder JavaScript zou het formulier zonder bevestiging verzenden.
  const ready = useHydrated();
  return (
    <form
      action={deleteAction}
      onSubmit={(event) => {
        if (!window.confirm(`Weet je zeker dat je "${name}" wilt verwijderen?`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={!ready} className={compact ? "text-xs text-mu hover:text-da hover:underline" : "btn text-da"}>
        Verwijderen
      </button>
    </form>
  );
}
