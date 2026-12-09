"use client";

import { useState, useTransition } from "react";
import { createEnrollmentToken, createIntegrationKey, revoke, type SecretResult } from "./actions";

/** Toont een nieuw geheim één keer, met kopieerknop. Na verversen is het weg; alleen de hash staat in de database. */
function OneTimeSecret({ label, token, expiresAt, children }: { label: string; token: string; expiresAt?: string | null; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  return <div className="mt-3 rounded-[var(--r-md)] border border-ln bg-sf2 p-3 text-sm" role="status">
    <p className="font-semibold">{label}</p>
    <p className="mt-1 text-mu">Kopieer dit nu. Je ziet het maar één keer; NEXORA bewaart alleen een hash.{expiresAt ? ` Geldig tot ${new Date(expiresAt).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })}.` : ""}</p>
    <div className="mt-2 flex gap-2">
      <input readOnly value={token} className="input mono flex-1 text-xs" aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(token); setCopied(true); }}>{copied ? "Gekopieerd" : "Kopiëren"}</button>
    </div>
    {children}
  </div>;
}

export function IntegrationKeyForm() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SecretResult | null>(null);
  return <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const form = event.currentTarget;
    start(async () => {
      const outcome = await createIntegrationKey(String(data.get("name") ?? ""), String(data.get("valid") ?? ""));
      setResult(outcome);
      if (outcome.ok) form.reset();
    });
  }}>
    <label className="flex flex-col gap-1">Naam<input name="name" required maxLength={80} placeholder="bijv. Monitoringkoppeling" className="input w-64" /></label>
    <label className="flex flex-col gap-1">Geldig
      <select name="valid" className="input w-auto" defaultValue="365"><option value="30">30 dagen</option><option value="90">90 dagen</option><option value="365">1 jaar</option><option value="">Tot intrekken</option></select>
    </label>
    <button className="btn-primary" disabled={pending}>{pending ? "Bezig…" : "Sleutel maken"}</button>
    {result && !result.ok && <p role="alert" className="w-full text-da">{result.error}</p>}
    {result?.ok && result.token && <div className="w-full"><OneTimeSecret label="Nieuwe API-sleutel" token={result.token} expiresAt={result.expiresAt} /></div>}
  </form>;
}

export function EnrollmentForm({ devices, origin }: { devices: { id: string; name: string }[]; origin: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SecretResult | null>(null);
  if (!devices.length) return <p className="text-sm text-mu">Voeg eerst een apparaat toe aan de inventaris; daarna kun je het hier aansluiten.</p>;
  return <form className="flex flex-wrap items-end gap-2 text-sm" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => setResult(await createEnrollmentToken(String(data.get("device") ?? ""), Number(data.get("minutes")))));
  }}>
    <label className="flex flex-col gap-1">Apparaat
      <select name="device" required className="input w-64" defaultValue=""><option value="" disabled>Kies een apparaat</option>{devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
    </label>
    <label className="flex flex-col gap-1">Token geldig
      <select name="minutes" className="input w-auto" defaultValue="60"><option value="15">15 minuten</option><option value="60">1 uur</option><option value="1440">24 uur</option></select>
    </label>
    <button className="btn-primary" disabled={pending}>{pending ? "Bezig…" : "Enrollment-token maken"}</button>
    {result && !result.ok && <p role="alert" className="w-full text-da">{result.error}</p>}
    {result?.ok && result.token && <div className="w-full"><OneTimeSecret label="Enrollment-token (eenmalig)" token={result.token} expiresAt={result.expiresAt}>
      <p className="mt-3 text-mu">Op het apparaat: ruil het token in voor een eigen apparaatsleutel.</p>
      <pre className="mono mt-1 overflow-x-auto rounded-[var(--r-sm)] border border-ln bg-sf p-2 text-xs">{`curl -X POST ${origin}/api/v1/enroll \\\n  -H "Content-Type: application/json" \\\n  -d '{"token":"${result.token}"}'`}</pre>
    </OneTimeSecret></div>}
  </form>;
}

export function RevokeButton({ kind, id, what }: { kind: "integration_key" | "enrollment_token" | "device_credential"; id: string; what: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return <span className="inline-flex flex-col items-end">
    <button type="button" disabled={pending} className="text-xs text-da hover:underline" onClick={() => {
      if (!window.confirm(`${what} intrekken? Verzoeken met deze sleutel worden direct geweigerd.`)) return;
      start(async () => { const r = await revoke(kind, id); setError(r.ok ? "" : r.error ?? "Intrekken is niet gelukt."); });
    }}>{pending ? "Bezig…" : "Intrekken"}</button>
    {error && <span role="alert" className="text-xs text-da">{error}</span>}
  </span>;
}
