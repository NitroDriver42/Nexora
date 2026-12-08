"use client";

type Props = {
  id: string;
  name: string;
  deleteAction: (formData: FormData) => Promise<void>;
  compact?: boolean;
};

export default function DeleteComponentButton({ id, name, deleteAction, compact = false }: Props) {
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
      <button type="submit" className={compact ? "text-xs text-da hover:underline" : "btn text-da"}>
        Verwijderen
      </button>
    </form>
  );
}
