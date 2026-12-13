"use client";

import { useRef, useState } from "react";
import { inviteMember, newInviteLink, type InviteResult } from "./actions";
import { useHydrated } from "@/components/useHydrated";
import { useActivity } from "@/components/useActivity";
import { useT } from "@/components/I18nProvider";
import { m } from "@/lib/i18n";

const FAILED: InviteResult = { ok: false, error: m("De actie kon niet worden uitgevoerd.") };

function useInvite() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);
  const ready = useHydrated();
  useActivity(pending);
  const run = async (action: () => Promise<InviteResult>) => {
    if (pending) return;
    setPending(true);
    setResult(await action().catch(() => FAILED));
    setPending(false);
  };
  return { pending, ready, result, run };
}

/** De uitnodigingslink, één keer zichtbaar. Na sluiten herlaadt de pagina, zodat de ledenlijst klopt. */
function InviteLink({ result }: { result: InviteResult }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  if (!result.link) return null;
  const link = result.link;
  return <div className="invite-link" role="status">
    <p className="font-semibold">{t("Uitnodigingslink voor {email}", { email: result.email ?? "" })}</p>
    <p className="mt-1 text-mu">
      {t("Geef deze link alleen aan deze persoon: wie hem heeft, kan het account activeren. Je ziet hem maar één keer; maak anders een nieuwe link.")}
      {result.expiresAt ? t(" Geldig tot {time}.", { time: t.dateTime(result.expiresAt) }) : ""}
    </p>
    <div className="mt-2 flex gap-2">
      <input readOnly value={link} className="input mono min-w-0 flex-1 text-xs" aria-label={t("Uitnodigingslink")} onFocus={(event) => event.currentTarget.select()} />
      <button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? t("Gekopieerd") : t("Kopiëren")}</button>
    </div>
    <button type="button" className="btn mt-3" onClick={() => window.location.reload()}>{t("Gekopieerd, sluiten")}</button>
  </div>;
}

/** Iemand uitnodigen of een bestaand account toevoegen (ADR 0023). */
export function InviteForm() {
  const t = useT();
  const { pending, ready, result, run } = useInvite();
  const form = useRef<HTMLFormElement>(null);
  if (result?.ok && result.link) return <InviteLink result={result} />;
  if (result?.ok && result.added) return <div className="invite-link" role="status">
    <p className="font-semibold">{t("{email} is toegevoegd.", { email: result.email ?? "" })}</p>
    <p className="mt-1 text-mu">{t("Dit account bestond al. De persoon logt in met het eigen wachtwoord en ziet de organisatie meteen.")}</p>
    <button type="button" className="btn mt-3" onClick={() => window.location.reload()}>{t("Sluiten")}</button>
  </div>;
  return <form ref={form} className="invite-form" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => inviteMember({ email: String(data.get("email") ?? ""), role: String(data.get("role") ?? ""), name: String(data.get("name") ?? "") }));
  }}>
    <label>{t("E-mailadres")}<input name="email" type="email" required maxLength={254} autoComplete="off" className="input" /></label>
    <label>{t("Naam (optioneel)")}<input name="name" maxLength={120} autoComplete="off" className="input" /></label>
    <label>{t("Rol")}
      <select name="role" className="input" defaultValue="viewer">
        <option value="viewer">{t("Alleen lezen")}</option>
        <option value="engineer">{t("Engineer")}</option>
        <option value="admin">{t("Beheerder")}</option>
      </select>
    </label>
    <button className={`btn-primary${pending ? " is-pending" : ""}`} aria-busy={pending} disabled={!ready || pending}>{t("Uitnodigen")}</button>
    {result?.error && <p role="alert" className="invite-error text-sm text-da">{t.loose(result.error)}</p>}
  </form>;
}

/** Nieuwe link voor iemand die nog niet heeft ingelogd. De link verschijnt in een venster. */
export function NewLinkButton({ userId }: { userId: string }) {
  const t = useT();
  const { pending, ready, result, run } = useInvite();
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button type="button" className={`btn${pending ? " is-pending" : ""}`} aria-busy={pending} disabled={!ready || pending}
      onClick={() => void run(async () => { const outcome = await newInviteLink(userId); if (outcome.ok) dialog.current?.showModal(); return outcome; })}>{t("Nieuwe link")}</button>
    {result?.error && <span role="alert" className="text-xs text-da">{t.loose(result.error)}</span>}
    <dialog ref={dialog} className="invite-dialog" aria-label={t("Nieuwe uitnodigingslink")}>{result?.ok && <InviteLink result={result} />}</dialog>
  </>;
}
