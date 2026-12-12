"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CONNECTION_TYPES, CRIT, TYPES, WORKLOAD_TYPES } from "@/lib/types";
import { statusField } from "@/lib/health";
import type { Environment } from "@/lib/environment";
import { createTopologyComponent, type TopologyDevicePayload } from "../actions";
import { useT } from "@/components/I18nProvider";
import { useActivity } from "@/components/useActivity";

type Device = { id: string; name: string; type: string };
type ConnectionDraft = TopologyDevicePayload["connections"][number];
type WorkloadDraft = TopologyDevicePayload["workloads"][number];
const blankConnection = (): ConnectionDraft => ({ targetId: "", kind: "physical", connectionType: "ethernet", sourceInterface: "", targetInterface: "", label: "", vlan: "", subnet: "" });
const blankWorkload = (): WorkloadDraft => ({ kind: "service", name: "", version: "", status: "registered", description: "" });

export default function TopologyInventoryForm({ devices, environment }: { devices: Device[]; environment: Environment }) {
  const t = useT();
  const usage = statusField(environment);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  useActivity(pending);
  const [error, setError] = useState("");
  const [connections, setConnections] = useState<ConnectionDraft[]>([]);
  const [workloads, setWorkloads] = useState<WorkloadDraft[]>([]);
  const setConnection = (index: number, patch: Partial<ConnectionDraft>) => setConnections((items) => items.map((item, current) => current === index ? { ...item, ...patch } : item));
  const setWorkload = (index: number, patch: Partial<WorkloadDraft>) => setWorkloads((items) => items.map((item, current) => current === index ? { ...item, ...patch } : item));
  const submit = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const payload: TopologyDevicePayload = {
      name: String(data.get("name") ?? ""), type: String(data.get("type") ?? "other"), ipAddress: String(data.get("ip") ?? ""), hostname: String(data.get("hostname") ?? ""),
      macAddress: String(data.get("mac") ?? ""), location: String(data.get("location") ?? ""), description: String(data.get("description") ?? ""), status: String(data.get("status") ?? "active"),
      criticality: String(data.get("criticality") ?? "normal"), vendor: String(data.get("vendor") ?? ""), model: String(data.get("model") ?? ""), version: String(data.get("version") ?? ""), owner: String(data.get("owner") ?? ""),
      connections, workloads,
    };
    setError("");
    startTransition(async () => {
      try { const result = await createTopologyComponent(payload); if (!result.ok || !result.id) { setError(t.loose(result.error ?? "Opslaan is niet gelukt.")); return; } router.push(`/infrastructure/environment/${result.id}`); }
      catch (reason) { setError(reason instanceof Error ? t.loose(reason.message) : t("Opslaan is niet gelukt.")); }
    });
  };
  return <section className="topology-create panel mb-3 px-4 py-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-semibold">{t("Apparaat toevoegen")}</h2><p className="text-xs text-mu">{t("Leg apparaatgegevens, links en de werkelijk geregistreerde software in één keer vast.")}</p></div><button type="button" onClick={() => setOpen((value) => !value)} className="btn-primary">{open ? t("Formulier sluiten") : t("Nieuw apparaat")}</button></div>
    {open && <form onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }} className="mt-4 space-y-5">
      <fieldset><legend>{t("Algemene gegevens")}</legend><div className="form-grid mt-2">
        <label>{t("Naam")}<input name="name" required maxLength={120} className="input mt-1" placeholder={t("bijv. SRV-APP-03")} /></label>
        <label>{t("Type")}<select name="type" className="input mt-1">{Object.entries(TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
        <label>{t("IP-adres")}<input name="ip" className="input mt-1" placeholder="192.168.1.10" /></label>
        <label>{t("Hostname")}<input name="hostname" className="input mt-1" placeholder="srv-app-03" /></label>
        <label>{t("MAC-adres")}<input name="mac" className="input mt-1" placeholder="00:11:22:33:44:55" /></label>
        <label>{t("Locatie")}<input name="location" className="input mt-1" placeholder={t("Datacenter A · rack 04")} /></label>
        <label>{t("Leverancier")}<input name="vendor" className="input mt-1" placeholder={t("Dell, Cisco…")} /></label>
        <label>{t("Model")}<input name="model" className="input mt-1" placeholder="PowerEdge R650" /></label>
        <label>{t("OS / versie")}<input name="version" className="input mt-1" placeholder="Ubuntu Server 24.04" /></label>
        <label>{t("Eigenaar")}<input name="owner" className="input mt-1" placeholder={t("Platformteam")} /></label>
        <label>{t(usage.label)}<select name="status" className="input mt-1">{Object.entries(usage.options).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
        <label>{t("Kritiek")}<select name="criticality" className="input mt-1">{Object.entries(CRIT).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
      </div><label className="mt-2 block">{t("Omschrijving")}<textarea name="description" className="input mt-1 min-h-20" placeholder={t("Rol, verantwoordelijkheden of relevante configuratie.")} /></label></fieldset>
      <fieldset><div className="flex items-center justify-between gap-2"><div><legend>{t("Verbindingen")}</legend><p className="text-xs text-mu">{t("Een fysieke of logische relatie met bestaande apparaten.")}</p></div><button type="button" className="btn" onClick={() => setConnections((items) => [...items, blankConnection()])}>{t("Verbinding toevoegen")}</button></div>
        <div className="mt-2 space-y-2">{connections.map((connection, index) => <div key={index} className="connection-draft">
          <select value={connection.targetId} onChange={(event) => setConnection(index, { targetId: event.target.value })} className="input"><option value="">{t("Verbonden apparaat…")}</option>{devices.map((device) => <option key={device.id} value={device.id}>{device.name} · {TYPES[device.type] ? t(TYPES[device.type]) : device.type}</option>)}</select>
          <select value={connection.kind} onChange={(event) => setConnection(index, { kind: event.target.value as ConnectionDraft["kind"] })} className="input"><option value="physical">{t("Fysiek")}</option><option value="logical">{t("Logisch")}</option></select>
          <select value={connection.connectionType} onChange={(event) => setConnection(index, { connectionType: event.target.value })} className="input">{Object.entries(CONNECTION_TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select>
          <input value={connection.sourceInterface} onChange={(event) => setConnection(index, { sourceInterface: event.target.value })} className="input" placeholder={t("Eigen poort")} />
          <input value={connection.targetInterface} onChange={(event) => setConnection(index, { targetInterface: event.target.value })} className="input" placeholder={t("Poort doel")} />
          <input value={connection.label} onChange={(event) => setConnection(index, { label: event.target.value })} className="input" placeholder={t("Naam verbinding")} />
          <input value={connection.vlan} onChange={(event) => setConnection(index, { vlan: event.target.value })} className="input" placeholder={t("VLAN")} />
          <input value={connection.subnet} onChange={(event) => setConnection(index, { subnet: event.target.value })} className="input" placeholder={t("Subnet (CIDR)")} />
          <button type="button" className="btn text-da" onClick={() => setConnections((items) => items.filter((_, current) => current !== index))}>{t("Verwijder")}</button>
        </div>)}</div>{!connections.length && <p className="mt-2 text-sm text-mu">{t("Nog geen verbindingen toegevoegd.")}</p>}</fieldset>
      <fieldset><div className="flex items-center justify-between gap-2"><div><legend>{t("Software en workloads")}</legend><p className="text-xs text-mu">{t("Handmatig ingevoerd; dit wordt niet als automatisch gecontroleerd gepresenteerd.")}</p></div><button type="button" className="btn" onClick={() => setWorkloads((items) => [...items, blankWorkload()])}>{t("Workload toevoegen")}</button></div>
        <div className="mt-2 space-y-2">{workloads.map((workload, index) => <div key={index} className="workload-draft">
          <select value={workload.kind} onChange={(event) => setWorkload(index, { kind: event.target.value })} className="input">{Object.entries(WORKLOAD_TYPES).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select>
          <input required value={workload.name} onChange={(event) => setWorkload(index, { name: event.target.value })} className="input" placeholder="Nginx, PostgreSQL…" />
          <input value={workload.version} onChange={(event) => setWorkload(index, { version: event.target.value })} className="input" placeholder={t("Versie")} />
          <select value={workload.status} onChange={(event) => setWorkload(index, { status: event.target.value })} className="input"><option value="running">{t("Actief")}</option><option value="stopped">{t("Gestopt")}</option><option value="degraded">{t("Gedegradeerd")}</option><option value="registered">{t("Geregistreerd")}</option><option value="unknown">{t("Onbekend")}</option></select>
          <input value={workload.description} onChange={(event) => setWorkload(index, { description: event.target.value })} className="input" placeholder={t("Omschrijving")} />
          <button type="button" className="btn text-da" onClick={() => setWorkloads((items) => items.filter((_, current) => current !== index))}>{t("Verwijder")}</button>
        </div>)}</div>{!workloads.length && <p className="mt-2 text-sm text-mu">{t("Nog geen geregistreerde software of services.")}</p>}</fieldset>
      {error && <p role="alert" className="rounded-md bg-das px-3 py-2 text-sm text-da">{error}</p>}
      <button disabled={pending} aria-busy={pending} className={`btn-primary${pending ? " is-pending" : ""}`}>{pending ? t("Opslaan…") : t("Apparaat, verbindingen en workloads opslaan")}</button>
    </form>}
  </section>;
}
