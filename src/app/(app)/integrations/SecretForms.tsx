"use client";

import { useState } from "react";
import { RowAction } from "@/components/ActionForm";
import { useHydrated } from "@/components/useHydrated";
import { agentAccepts } from "@/lib/connect";
import { createEnrollmentToken, createIntegrationKey, revoke, type SecretResult } from "./actions";
import { useT } from "@/components/I18nProvider";
import { useActivity } from "@/components/useActivity";
import { m } from "@/lib/i18n";

const FAILED: SecretResult = { ok: false, error: m("De actie kon niet worden uitgevoerd.") };

/** Voert een actie uit die een geheim teruggeeft. De pagina herlaadt pas op verzoek, anders is het geheim meteen weg. */
function useSecret() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<SecretResult | null>(null);
  const ready = useHydrated();
  useActivity(pending);
  const run = async (action: () => Promise<SecretResult>) => {
    if (pending) return false;
    setPending(true);
    const outcome = await action().catch(() => FAILED);
    setResult(outcome);
    setPending(false);
    return outcome.ok;
  };
  return { pending, ready, result, run };
}

/** Toont een nieuw geheim één keer, met kopieerknop. Na verversen is het weg; alleen de hash staat in de database. */
function OneTimeSecret({ label, token, expiresAt, children }: { label: string; token: string; expiresAt?: string | null; children?: React.ReactNode }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return <div className="mt-3 rounded-[var(--r-md)] border border-ln bg-sf2 p-3 text-sm" role="status">
    <p className="font-semibold">{label}</p>
    <p className="mt-1 text-mu">{t("Kopieer dit nu. Je ziet het maar één keer; NEXORA bewaart alleen een hash.")}{expiresAt ? t(" Geldig tot {time}.", { time: t.dateTime(expiresAt, { timeZone: "Europe/Amsterdam" }) }) : ""}</p>
    <div className="mt-2 flex gap-2">
      <input readOnly value={token} className="input mono min-w-0 flex-1 text-xs" aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(token); setCopied(true); }}>{copied ? t("Gekopieerd") : t("Kopiëren")}</button>
    </div>
    {children}
    <button type="button" className="btn mt-3" onClick={() => window.location.reload()}>{t("Gekopieerd, sluiten")}</button>
  </div>;
}

export function IntegrationKeyForm() {
  const t = useT();
  const { pending, ready, result, run } = useSecret();
  return <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (await run(() => createIntegrationKey(String(data.get("name") ?? ""), String(data.get("valid") ?? "")))) form.reset();
  }}>
    <label className="flex flex-col gap-1">{t("Naam")}<input name="name" required maxLength={80} placeholder={t("bijv. Monitoringkoppeling")} className="input w-64" /></label>
    <label className="flex flex-col gap-1">{t("Geldig")}
      <select name="valid" className="input w-auto" defaultValue="365"><option value="30">{t("30 dagen")}</option><option value="90">{t("90 dagen")}</option><option value="365">{t("1 jaar")}</option><option value="">{t("Tot intrekken")}</option></select>
    </label>
    <button className={`btn-primary${pending ? " is-pending" : ""}`} aria-busy={pending} disabled={!ready || pending}>{pending ? t("Bezig…") : t("Sleutel maken")}</button>
    {result && !result.ok && <p role="alert" className="w-full text-da">{t.loose(result.error ?? "")}</p>}
    {result?.ok && result.token && <div className="w-full min-w-0"><OneTimeSecret label={t("Nieuwe API-sleutel")} token={result.token} expiresAt={result.expiresAt} /></div>}
  </form>;
}

export function EnrollmentForm({ devices, origin, selected = "" }: { devices: { id: string; name: string }[]; origin: string; selected?: string }) {
  const t = useT();
  const { pending, ready, result, run } = useSecret();
  if (!devices.length) return <p className="text-sm text-mu">{t("Voeg eerst een apparaat toe aan de inventaris; daarna kun je het hier aansluiten.")}</p>;
  return <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => createEnrollmentToken(String(data.get("device") ?? ""), Number(data.get("minutes"))));
  }}>
    <label className="flex flex-col gap-1">{t("Apparaat")}
      <select name="device" required className="input w-64" defaultValue={selected}><option value="" disabled>{t("Kies een apparaat")}</option>{devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
    </label>
    <label className="flex flex-col gap-1">{t("Token geldig")}
      <select name="minutes" className="input w-auto" defaultValue="60"><option value="15">{t("15 minuten")}</option><option value="60">{t("1 uur")}</option><option value="1440">{t("24 uur")}</option></select>
    </label>
    <button className={`btn-primary${pending ? " is-pending" : ""}`} aria-busy={pending} disabled={!ready || pending}>{pending ? t("Bezig…") : t("Enrollment-token maken")}</button>
    {result && !result.ok && <p role="alert" className="w-full text-da">{t.loose(result.error ?? "")}</p>}
    {result?.ok && result.token && <div className="w-full min-w-0"><OneTimeSecret label={t("Enrollment-token (eenmalig)")} token={result.token} expiresAt={result.expiresAt}>
      <p className="mt-3 font-medium">{t("Windows-agent")}</p>
      <p className="mt-1 text-mu">{t("Start dit op de computer in PowerShell, als administrator. De agent vraagt daarna om het token.")}</p>
      <pre className="mono mt-1 overflow-x-auto rounded-[var(--r-sm)] border border-ln bg-sf p-2 text-xs" tabIndex={0} aria-label={t("Installatieopdracht")}>{`.\\nexora-agent.exe install --server ${origin}`}</pre>
      {!agentAccepts(origin) && <p className="mt-1 text-da">{t("De agent weigert dit adres: hij verstuurt gegevens alleen via https. Open NEXORA via het https-adres.")}</p>}
      <p className="mt-3 font-medium">{t("Eigen koppeling")}</p>
      <p className="mt-1 text-mu">{t("Ruil het token zelf in voor een apparaatsleutel.")}</p>
      <pre className="mono mt-1 overflow-x-auto rounded-[var(--r-sm)] border border-ln bg-sf p-2 text-xs" tabIndex={0} aria-label={t("Voorbeeld met curl")}>{`curl -X POST ${origin}/api/v1/enroll \\\n  -H "Content-Type: application/json" \\\n  -d '{"token":"${result.token}"}'`}</pre>
    </OneTimeSecret></div>}
  </form>;
}

export function RevokeButton({ kind, id, what }: { kind: "integration_key" | "enrollment_token" | "device_credential"; id: string; what: string }) {
  const t = useT();
  return <RowAction action={(target) => revoke(kind, target)} id={id} label={t("Intrekken")} busyLabel={t("Bezig…")} className="text-xs text-da hover:underline"
    confirm={t("{what} intrekken? Verzoeken met deze sleutel worden direct geweigerd.", { what })} />;
}
