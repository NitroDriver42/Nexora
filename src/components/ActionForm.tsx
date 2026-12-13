"use client";

// Formulieren en rijknoppen die een server-actie met ActionResult aanroepen. Een fout staat bij het
// formulier; na succes laadt de pagina volledig opnieuw.
// Waarom opnieuw laden en geen revalidatePath of router.refresh(): in de productiebuild (Next 15.5.29)
// bleef de client-router na zo'n verversing geregeld hangen. De knop bleef dan op "Bezig…" staan en
// de nieuwe gegevens verschenen pas na herladen. Gemeten met Playwright; zie docs/adr/0013.
import { createContext, useContext, useState, type ButtonHTMLAttributes, type FormEvent, type FormHTMLAttributes, type ReactNode } from "react";
import type { ActionResult } from "@/app/(app)/actions";
import { useHydrated } from "./useHydrated";
import { useT } from "./I18nProvider";
import { useActivity } from "./useActivity";
import { m } from "@/lib/i18n";

const FAILED = m("De actie kon niet worden uitgevoerd.");

/** Laadt de huidige pagina opnieuw, zonder een oude foutmelding in de URL. */
function reloadPage() {
  const url = new URL(window.location.href);
  url.searchParams.delete("fout");
  window.location.replace(url.toString());
}

const Pending = createContext(false);

/** Verzendknop binnen een ActionForm; is uitgeschakeld tot de pagina klaar is en zolang de actie loopt. */
export function ActionButton({ children, className = "btn", disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const pending = useContext(Pending);
  const ready = useHydrated();
  return <button {...rest} disabled={!ready || pending || disabled} aria-busy={pending} className={`${className}${pending ? " is-pending" : ""}`}>{children}</button>;
}

type FormProps = Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> & {
  action: (form: FormData) => Promise<ActionResult>;
  children: ReactNode;
};

/** Formulier voor een client-actie. Plaats er een ActionButton in. */
export default function ActionForm({ action, children, ...rest }: FormProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const t = useT();
  useActivity(pending);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const result = await action(data);
      if (result.ok) return reloadPage(); // knop blijft bezig tot de nieuwe pagina er is
      setError(result.error ?? FAILED);
    } catch {
      setError(FAILED);
    }
    setPending(false);
  };
  return <form {...rest} onSubmit={submit}>
    <Pending.Provider value={pending}>{children}</Pending.Provider>
    {error && <p role="alert" className="text-sm text-da">{t.loose(error)}</p>}
  </form>;
}

/** Knop in een tabelrij die `action(id)` aanroept, met optionele bevestiging. */
export function RowAction({ action, id, label, busyLabel, confirm, className = "btn" }: {
  action: (id: string) => Promise<ActionResult>; id: string; label: string; busyLabel: string; confirm?: string; className?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const ready = useHydrated();
  const t = useT();
  useActivity(pending);
  const run = async () => {
    if (pending || (confirm && !window.confirm(confirm))) return;
    setPending(true);
    setError("");
    try {
      const result = await action(id);
      if (result.ok) return reloadPage();
      setError(result.error ?? FAILED);
    } catch {
      setError(FAILED);
    }
    setPending(false);
  };
  return <span className="inline-flex flex-col items-start gap-1">
    <button type="button" disabled={!ready || pending} aria-busy={pending} className={`${className}${pending ? " is-pending" : ""}`} onClick={run}>{pending ? busyLabel : label}</button>
    {error && <span role="alert" className="text-xs text-da">{t.loose(error)}</span>}
  </span>;
}
