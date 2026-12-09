"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HARDWARE_CATEGORIES, parseHardwareInventory, type HardwareCategory, type HardwareInventoryPayload } from "@/lib/hardware";

type Props = {
  onSave: (payload: HardwareInventoryPayload) => Promise<{ ok: boolean; error?: string; id?: string }>;
};

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "Niet beschikbaar";
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "De inventarisatie is mislukt.";
}

export default function HardwareScanner({ onSave }: Props) {
  const router = useRouter();
  const [inventory, setInventory] = useState<HardwareInventoryPayload | null>(null);
  const [category, setCategory] = useState<HardwareCategory>("laptop");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function detect() {
    setBusy(true);
    setError(null);
    setInventory(null);
    setConsent(false);
    try {
      const response = await fetch("http://127.0.0.1:43127/v1/inventory", {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        headers: { "X-Nexora-Request": "hardware-inventory" },
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const detail = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
          ? body.error
          : "De lokale agent kon de inventarisatie niet uitvoeren.";
        throw new Error(detail);
      }
      const parsed = parseHardwareInventory(body);
      setCategory(parsed.category);
      setInventory(parsed);
    } catch (caught) {
      const message = errorText(caught);
      setError(message.includes("Failed to fetch") || message.includes("NetworkError")
        ? "De lokale agent is niet bereikbaar. Start de NEXORA Windows-agent en controleer of deze voor deze lokale app-origin is gestart."
        : message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!inventory || !consent) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onSave({ ...inventory, category });
      if (!result.ok || !result.id) {
        setError(result.error ?? "De hardware-inventaris kon niet worden opgeslagen.");
        setBusy(false);
        return;
      }
      router.push(`/infrastructure/environment/${result.id}/hardware`);
      router.refresh();
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  }

  return (
    <section className="card hardware-scanner">
      <p className="section-kicker">Lokale Windows-agent</p>
      <h2>Detecteer mijn laptop</h2>
      <p className="lead mb-3">
        De agent leest alleen hardwaregegevens en de lijst met geïnstalleerde software. Je kunt de resultaten eerst controleren.
      </p>
      <button type="button" className="btn-primary" onClick={detect} disabled={busy}>
        {busy && !inventory ? "Inventariseren…" : "Detecteer mijn laptop"}
      </button>
      {error && <p className="mt-3 rounded-lg bg-das px-3 py-2 text-sm text-da" role="alert">{error}</p>}
      {inventory && (
        <div className="mt-4 grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Categorie
              <select className="input mt-1" value={category} onChange={(event) => setCategory(event.target.value as HardwareCategory)}>
                {HARDWARE_CATEGORIES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
              </select>
            </label>
            <div className="rounded-xl border border-ln bg-bg/60 p-3 text-sm">
              <strong>{inventory.system.hostname}</strong>
              <p className="text-mu">{[inventory.system.manufacturer, inventory.system.model].filter(Boolean).join(" · ") || "Model niet beschikbaar"}</p>
              <p className="text-mu">{[inventory.system.operatingSystem, inventory.system.osVersion].filter(Boolean).join(" · ") || "Besturingssysteem niet beschikbaar"}</p>
            </div>
          </div>
          <div className="grid gap-2 text-sm sm:grid-cols-3">
            <p className="rounded-lg border border-ln p-3"><strong>Processor</strong><br />{inventory.processor.model ?? "Niet beschikbaar"}</p>
            <p className="rounded-lg border border-ln p-3"><strong>Geheugen</strong><br />{formatBytes(inventory.memory.totalBytes)}</p>
            <p className="rounded-lg border border-ln p-3"><strong>Opslag</strong><br />{inventory.storage.length} fysieke schijf/schijven · {inventory.volumes.length} volume(s)</p>
            <p className="rounded-lg border border-ln p-3"><strong>Netwerk</strong><br />{inventory.network.length} adapter(s)</p>
            <p className="rounded-lg border border-ln p-3"><strong>Grafisch</strong><br />{inventory.gpu.length} adapter(s)</p>
            <p className="rounded-lg border border-ln p-3"><strong>Software</strong><br />{inventory.software.length} programma&apos;s</p>
          </div>
          <details className="rounded-xl border border-ln p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Alle gevonden gegevens bekijken</summary>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <strong>Systeem en firmware</strong>
                <p className="text-mu">Serienummer: {inventory.system.serialNumber ?? "Niet beschikbaar"}</p>
                <p className="text-mu">UUID: {inventory.system.uuid ?? "Niet beschikbaar"}</p>
                <p className="text-mu">BIOS: {[inventory.system.biosManufacturer, inventory.system.biosVersion].filter(Boolean).join(" · ") || "Niet beschikbaar"}</p>
                <p className="text-mu">Moederbord: {[inventory.system.baseboardManufacturer, inventory.system.baseboardModel].filter(Boolean).join(" · ") || "Niet beschikbaar"}</p>
                <p className="text-mu">CPU: {inventory.processor.model ?? "Niet beschikbaar"}</p>
                <p className="text-mu">RAM: {formatBytes(inventory.memory.totalBytes)} · {inventory.memory.type ?? "type onbekend"}</p>
              </div>
              <div>
                <strong>Schijven en netwerk</strong>
                <ul className="text-mu">
                  {inventory.storage.map((disk, index) => <li key={`disk-${index}`}>{[disk.manufacturer, disk.model, disk.mediaType].filter(Boolean).join(" · ") || "Schijf"} · {formatBytes(disk.sizeBytes)}</li>)}
                  {inventory.network.map((adapter, index) => <li key={`network-${index}`}>
                    {[adapter.name, adapter.macAddress, ...adapter.ipAddresses].filter(Boolean).join(" · ") || "Netwerkadapter"}
                  </li>)}
                </ul>
              </div>
            </div>
            <strong className="mt-3 block">Geïnstalleerde software ({inventory.software.length})</strong>
            <div className="mt-1 max-h-56 overflow-auto">
              <table className="w-full min-w-[560px]"><thead><tr>
                <th className="th">Naam</th><th className="th">Fabrikant / versie</th><th className="th">Installatielocatie</th>
              </tr></thead><tbody>
                {inventory.software.map((program, index) => <tr key={`${program.name}-${program.version}-${index}`}>
                  <td className="td">{program.name}</td>
                  <td className="td">{[program.publisher, program.version].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="td break-all">{program.installLocation ?? "—"}</td>
                </tr>)}
                {!inventory.software.length && <tr><td className="td text-mu" colSpan={3}>Geen softwaregegevens gevonden.</td></tr>}
              </tbody></table>
            </div>
          </details>
          {inventory.warnings.length > 0 && (
            <div className="rounded-lg bg-was px-3 py-2 text-sm text-wa">
              <strong>Let op:</strong> {inventory.warnings.join(" ")}
            </div>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>Ik heb de inventaris bekeken en geef toestemming om deze gegevens, waaronder serienummer, UUID, netwerkadressen en softwarelijst, op te slaan voor mijn organisatie.</span>
          </label>
          <button type="button" className="btn-primary justify-self-start" onClick={save} disabled={busy || !consent}>
            {busy ? "Opslaan…" : "Bevestigen en toevoegen"}
          </button>
        </div>
      )}
    </section>
  );
}
