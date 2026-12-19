"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useT } from "@/components/I18nProvider";
import Status from "@/components/Status";
import type { Msg } from "@/lib/i18n";
import { applyDeviceImport, previewDeviceImport, type ImportPreview, type ImportResult, type PreviewRow } from "./actions";

const MAX_BYTES = 512 * 1024;
const ACTION_LABEL: Record<PreviewRow["action"], Msg> = { create: "Nieuw", update: "Bijwerken", unchanged: "Ongewijzigd", error: "Fout" };

/** Bestand kiezen, eerst het voorbeeld bekijken, dan pas opslaan (ADR 0029). */
export default function ImportForm({ templateHref }: { templateHref: string }) {
  const t = useT();
  const [text, setText] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();

  async function choose(file: File | undefined) {
    setPreview(null); setResult(null); setText(null); setFileError("");
    if (!file) return;
    if (file.size > MAX_BYTES) { setFileError(t("Het bestand is te groot.")); return; }
    const content = await file.text();
    setText(content);
    start(async () => setPreview(await previewDeviceImport(content)));
  }
  function save() {
    if (!text) return;
    start(async () => {
      const saved = await applyDeviceImport(text);
      setResult(saved);
      if (saved.ok) setPreview(null);
    });
  }

  const ready = preview?.ok ? preview : null;
  const work = ready ? ready.counts.create + ready.counts.update : 0;

  return <div className="space-y-4">
    <section className="panel" aria-labelledby="import-file">
      <div className="panel-head"><h2 id="import-file">{t("1. Bestand kiezen")}</h2><a className="btn" href={templateHref} download>{t("Voorbeeldbestand downloaden")}</a></div>
      <div className="panel-body space-y-2 text-sm">
        <label htmlFor="import-csv" className="font-medium">{t("CSV-bestand (hoogstens 1000 rijen)")}</label>
        <input id="import-csv" type="file" accept=".csv,text/csv" className="input" onChange={(event) => void choose(event.target.files?.[0])} />
        <p className="text-mu">{t("Een apparaat wordt herkend aan zijn naam. Lege cellen veranderen niets en er wordt nooit iets verwijderd. Een export van de inventaris kun je hier ook weer inlezen.")}</p>
        {fileError && <p role="alert"><Status severity="critical" label={fileError} /></p>}
      </div>
    </section>

    {pending && <p className="text-sm text-mu" role="status">{t("Bezig…")}</p>}
    {preview && !preview.ok && <p role="alert"><Status severity="critical" label={preview.error} /></p>}
    {result && !result.ok && <p role="alert"><Status severity="critical" label={result.error} /></p>}
    {result?.ok && <p role="status" className="panel panel-body text-sm">
      {t("Klaar: {created} toegevoegd, {updated} bijgewerkt.", { created: result.created, updated: result.updated })} <Link href="/infrastructure/environment">{t("Naar de inventaris")}</Link>
    </p>}

    {ready && <section className="panel" aria-labelledby="import-preview">
      <div className="panel-head"><h2 id="import-preview">{t("2. Controleren")}</h2></div>
      <dl className="facts is-count">
        <div><dt>{t("Nieuw")}</dt><dd className="font-mono">{ready.counts.create}</dd></div>
        <div><dt>{t("Bijwerken")}</dt><dd className="font-mono">{ready.counts.update}</dd></div>
        <div><dt>{t("Ongewijzigd")}</dt><dd className="font-mono">{ready.counts.unchanged}</dd></div>
        <div><dt>{t("Fouten")}</dt><dd className="font-mono">{ready.counts.error}</dd></div>
      </dl>
      {!!ready.ignored.length && <p className="panel-body text-sm text-mu">{t("Genegeerde kolommen: {kolommen}.", { kolommen: ready.ignored.join(", ") })}</p>}
      {!!ready.rows.length && <div className="overflow-x-auto"><table className="data-table min-w-[620px]">
        <thead><tr><th scope="col" className="w-16">{t("Rij")}</th><th scope="col">{t("Naam")}</th><th scope="col" className="w-28">{t("Actie")}</th><th scope="col">{t("Details")}</th></tr></thead>
        <tbody>{ready.rows.map((row) => <tr key={row.row} data-sev={row.action === "error" ? "critical" : undefined}>
          <td className="font-mono text-xs">{row.row}</td>
          <td className="font-medium">{row.name || <span className="text-mu">—</span>}</td>
          <td>{row.action === "error" ? <Status severity="critical" label={t(ACTION_LABEL[row.action])} /> : <span className="tag">{t(ACTION_LABEL[row.action])}</span>}</td>
          <td className="text-sm">{row.details.join(row.action === "error" ? " " : ", ")}</td>
        </tr>)}</tbody>
      </table></div>}
      <div className="panel-body flex flex-wrap items-center gap-3 border-t border-ln">
        <button type="button" className="btn-primary" disabled={pending || !!ready.counts.error || !work} onClick={save}>
          {t("Importeren")}
        </button>
        <span className="text-sm text-mu">
          {ready.counts.error ? t("Los eerst de fouten in het bestand op en kies het opnieuw.") : work ? t("Er wordt pas iets opgeslagen als je op Importeren klikt.") : t("Er is niets te importeren: alles is al gelijk.")}
        </span>
      </div>
    </section>}
  </div>;
}
