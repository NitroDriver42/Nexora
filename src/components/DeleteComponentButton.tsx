"use client";

import { useHydrated } from "./useHydrated";
import { useT } from "./I18nProvider";

type Props = {
  id: string;
  name: string;
  deleteAction: (formData: FormData) => Promise<void>;
  compact?: boolean;
};

export default function DeleteComponentButton({ id, name, deleteAction, compact = false }: Props) {
  // Zonder JavaScript zou het formulier zonder bevestiging verzenden.
  const ready = useHydrated();
  const t = useT();
  return (
    <form
      action={deleteAction}
      onSubmit={(event) => {
        if (!window.confirm(t("Weet je zeker dat je “{name}” wilt verwijderen?", { name }))) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={!ready} className={compact ? "text-xs text-mu hover:text-da hover:underline" : "btn text-da"}>
        {t("Verwijderen")}
      </button>
    </form>
  );
}
