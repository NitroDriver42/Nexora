import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/validate";
import { getContext } from "@/lib/org";
import { HARDWARE_CATEGORIES, inventorySource } from "@/lib/hardware";
import { HEALTH, toHealth } from "@/lib/health";
import { canEdit } from "@/lib/types";
import { updateManualHardware } from "@/app/(app)/hardware/actions";
import { m, type Msg, type T } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonRecord : {};
}

function asRows(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => typeof item === "object" && item !== null && !Array.isArray(item)) : [];
}

/** Leeg als de waarde ontbreekt; SpecList en de tabellen tonen dan "Niet beschikbaar" in de taal van de gebruiker. */
function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "";
}

function inputValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function formatBytes(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(0)} MB`;
  return `${(value / 1024 ** 3).toFixed(1)} GB`;
}

function formatDate(t: T, value: string | null): string {
  if (!value) return t("Nog niet geïnventariseerd");
  return t.dateTime(value);
}

const TABS = [["overzicht", m("Overzicht")], ["hardware", m("Hardware")], ["processor", m("Processor")], ["geheugen", m("Geheugen")], ["opslag", m("Opslag")], ["netwerk", m("Netwerk")], ["grafisch", m("Grafisch")], ["software", m("Software")], ["geschiedenis", m("Geschiedenis")], ["agent", m("Agent")]] as const;

function SpecList({ entries, t }: { entries: [Msg, string][]; t: T }) {
  return (
    <dl className="hardware-spec-grid">
      {entries.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value || t("Niet beschikbaar")}</dd></div>)}
    </dl>
  );
}

export default async function HardwareDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const na = t("Niet beschikbaar");
  const { data: hardware, error: hardwareError } = await supabase.from("hardware_inventory")
    .select("id, component_id, category, source, inventory, last_scanned_at, updated_at")
    .eq("org_id", orgId).eq("component_id", id).maybeSingle();
  if (hardwareError) throw new Error(hardwareError.message);
  if (!hardware) return <section className="card text-sm">
    <h3 className="font-semibold">{t("Nog geen hardwaregegevens")}</h3>
    <p className="mt-1 text-mu">{t("Voor dit apparaat zijn geen processor-, geheugen- of schijfgegevens vastgelegd. Die komen binnen via de Windows-agent, de API of een handmatige registratie.")}</p>
    {canEdit(role) && <p className="mt-3"><Link className="btn" href="/infrastructure/discovery#handmatig">{t("Hardware registreren")}</Link></p>}
  </section>;

  const [componentResult, softwareResult, scansResult, agentResult] = await Promise.all([
    supabase.from("device_overview").select("id, name, hostname, vendor, model, os_or_version, health, last_seen_at")
      .eq("org_id", orgId).eq("id", id).maybeSingle(),
    supabase.from("software_inventory").select("id, name, publisher, version, install_date, install_location, category, inventoried_at")
      .eq("org_id", orgId).eq("component_id", id).order("name"),
    supabase.from("inventory_scans").select("id, source, software_count, warnings, scanned_at")
      .eq("org_id", orgId).eq("component_id", id).order("scanned_at", { ascending: false }).limit(25),
    supabase.rpc("agent_overview", { p_org: orgId }).eq("component_id", id).maybeSingle(),
  ]);
  if (componentResult.error) throw new Error(componentResult.error.message);
  if (softwareResult.error) throw new Error(softwareResult.error.message);
  if (scansResult.error) throw new Error(scansResult.error.message);
  if (agentResult.error) throw new Error(agentResult.error.message);
  const component = componentResult.data;
  if (!component) notFound();

  const inventory = asRecord(hardware.inventory);
  const system = asRecord(inventory.system);
  const processor = asRecord(inventory.processor);
  const memory = asRecord(inventory.memory);
  const networkRows = asRows(inventory.network);
  const firstNetwork = networkRows[0] ?? {};
  const firstDisk = asRows(inventory.storage)[0] ?? {};
  const software = softwareResult.data ?? [];
  const scans = scansResult.data ?? [];
  const agent = agentResult.data;
  const category = HARDWARE_CATEGORIES.find((item) => item.value === hardware.category);
  const categoryLabel = category ? t(category.label) : hardware.category;
  const canEditHardware = canEdit(role);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-mu">{[categoryLabel, component.vendor, component.model].filter(Boolean).join(" · ")}</span>
        <span className="tag">{t("Bron: {source}", { source: t(inventorySource(hardware.source)) })}</span>
      </div>

      <nav className="hardware-tabs mt-4" aria-label={t("Hardwaredetails")}>
        {TABS.map(([tab, label]) =>
          <a href={`#${tab}`} key={tab}>{t(label)}</a>)}
      </nav>

      {hardware.source === "manual" && canEditHardware && <section className="card">
        <p className="section-kicker">{t("Handmatig geregistreerd")}</p><h3 className="font-semibold">{t("Hardwaregegevens bewerken")}</h3>
        <form action={updateManualHardware} className="form-grid mt-3 text-sm">
          <input type="hidden" name="id" value={id} />
          <label>{t("Naam")}<input name="name" required maxLength={120} defaultValue={component.name} className="input mt-1" /></label>
          <label>{t("Categorie")}<select name="category" defaultValue={hardware.category} className="input mt-1">{HARDWARE_CATEGORIES.map((item) => <option value={item.value} key={item.value}>{t(item.label)}</option>)}</select></label>
          <label>{t("Hostname")}<input name="hostname" maxLength={120} defaultValue={inputValue(system.hostname ?? component.hostname)} className="input mt-1" /></label>
          <label>{t("Fabrikant")}<input name="manufacturer" maxLength={200} defaultValue={inputValue(system.manufacturer ?? component.vendor)} className="input mt-1" /></label>
          <label>{t("Model")}<input name="model" maxLength={200} defaultValue={inputValue(system.model ?? component.model)} className="input mt-1" /></label>
          <label>{t("Serienummer")}<input name="serialNumber" maxLength={200} defaultValue={inputValue(system.serialNumber)} className="input mt-1" /></label>
          <label>{t("Systeem-UUID")}<input name="uuid" maxLength={100} defaultValue={inputValue(system.uuid)} className="input mt-1" /></label>
          <label>{t("Besturingssysteem")}<input name="operatingSystem" maxLength={200} defaultValue={inputValue(system.operatingSystem)} className="input mt-1" /></label>
          <label>{t("OS-versie")}<input name="osVersion" maxLength={100} defaultValue={inputValue(system.osVersion)} className="input mt-1" /></label>
          <label>{t("BIOS-versie")}<input name="biosVersion" maxLength={200} defaultValue={inputValue(system.biosVersion)} className="input mt-1" /></label>
          <label>{t("Firmwareversie")}<input name="firmwareVersion" maxLength={200} defaultValue={inputValue(system.firmwareVersion)} className="input mt-1" /></label>
          <label>{t("Beheer-IP-adres")}<input name="managementIpAddress" maxLength={45} defaultValue={inputValue(system.managementIpAddress ?? (Array.isArray(firstNetwork.ipAddresses) ? firstNetwork.ipAddresses[0] : ""))} className="input mt-1" /></label>
          <label>{t("MAC-adres")}<input name="macAddress" maxLength={40} defaultValue={inputValue(firstNetwork.macAddress)} className="input mt-1" /></label>
          <label>{t("Processormodel")}<input name="processorModel" maxLength={300} defaultValue={inputValue(processor.model)} className="input mt-1" /></label>
          <label>{t("CPU-cores")}<input name="processorCores" type="number" min={0} max={4096} step={1} defaultValue={inputValue(processor.physicalCores)} className="input mt-1" /></label>
          <label>{t("Geheugen (GB)")}<input name="memoryGb" type="number" min={0} max={2048} step="any" defaultValue={typeof memory.totalBytes === "number" ? String(memory.totalBytes / 1024 ** 3) : ""} className="input mt-1" /></label>
          <label>{t("Opslag (GB)")}<input name="storageGb" type="number" min={0} max={100000} step="any" defaultValue={typeof firstDisk.sizeBytes === "number" ? String(firstDisk.sizeBytes / 1024 ** 3) : ""} className="input mt-1" /></label>
          <label className="md:col-span-2">{t("Notities")}<textarea name="notes" maxLength={2000} defaultValue={inputValue(system.notes)} className="input mt-1 min-h-20" /></label>
          <button className="btn-primary self-start">{t("Hardware opslaan")}</button>
        </form>
      </section>}

      <div className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
        <section id="overzicht" className="card">
          <p className="section-kicker">{t("Overzicht")}</p><h3 className="font-semibold">{t("Apparaatstatus")}</h3>
          <SpecList t={t} entries={[
            [m("Status"), t(HEALTH[toHealth(component.health)].label)],
            [m("Laatst bijgewerkt"), formatDate(t, hardware.last_scanned_at ?? hardware.updated_at)],
            [m("Besturingssysteem"), [system.operatingSystem, system.osVersion, system.osBuild].filter(Boolean).map(text).join(" ")],
            [m("Systeemarchitectuur"), text(system.architecture)],
            [m("Installatiedatum"), text(system.installDate)],
          ]} />
        </section>

        <section id="hardware" className="card">
          <p className="section-kicker">{t("Hardware")}</p><h3 className="font-semibold">{t("Systeem en firmware")}</h3>
          <SpecList t={t} entries={[
            [m("Fabrikant"), text(system.manufacturer ?? component.vendor)],
            [m("Model"), text(system.model ?? component.model)],
            [m("Computernaam"), text(system.hostname ?? component.hostname)],
            [m("Serienummer"), text(system.serialNumber)],
            [m("Systeem-UUID"), text(system.uuid)],
            [m("BIOS-fabrikant"), text(system.biosManufacturer)],
            [m("BIOS-versie"), text(system.biosVersion)],
            [m("Moederbordfabrikant"), text(system.baseboardManufacturer)],
            [m("Moederbordmodel"), text(system.baseboardModel)],
            [m("Firmwareversie"), text(system.firmwareVersion)],
            [m("Notities"), text(system.notes)],
          ]} />
        </section>

        <section id="processor" className="card">
          <p className="section-kicker">{t("Processor")}</p><h3 className="font-semibold">{t("CPU")}</h3>
          <SpecList t={t} entries={[
            [m("Fabrikant"), text(processor.manufacturer)],
            [m("Model"), text(processor.model)],
            [m("Fysieke cores"), text(processor.physicalCores)],
            [m("Logische processors"), text(processor.logicalProcessors)],
            [m("Maximale kloksnelheid"), typeof processor.maxClockMhz === "number" ? `${processor.maxClockMhz} MHz` : na],
            [m("Architectuur"), text(processor.architecture)],
          ]} />
        </section>

        <section id="geheugen" className="card">
          <p className="section-kicker">{t("Geheugen")}</p><h3 className="font-semibold">{t("RAM")}</h3>
          <SpecList t={t} entries={[
            [m("Totaal"), formatBytes(memory.totalBytes)],
            [m("Beschikbaar tijdens scan"), formatBytes(memory.availableBytes)],
            [m("Type"), text(memory.type)],
            [m("Snelheid"), typeof memory.speedMhz === "number" ? `${memory.speedMhz} MHz` : na],
            [m("Geheugenslots gebruikt"), text(memory.slotsUsed)],
            [m("Geheugenslots totaal"), text(memory.slotsTotal)],
          ]} />
        </section>

        <section id="opslag" className="card">
          <p className="section-kicker">{t("Opslag")}</p><h3 className="font-semibold">{t("Fysieke schijven")}</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[400px]"><thead><tr><th className="th">{t("Fabrikant / model")}</th><th className="th">{t("Type")}</th><th className="th">{t("Capaciteit")}</th></tr></thead>
              <tbody>{asRows(inventory.storage).map((disk, index) => <tr key={index}>
                <td className="td">{[disk.manufacturer, disk.model].filter(Boolean).map(text).join(" ") || na}</td>
                <td className="td">{text(disk.mediaType) || na}</td><td className="td">{formatBytes(disk.sizeBytes) || na}</td>
              </tr>)}
              {!asRows(inventory.storage).length && <tr><td className="td text-mu" colSpan={3}>{t("Geen fysieke schijven gevonden.")}</td></tr>}</tbody>
            </table>
          </div>
          <h3 className="mt-4 text-sm font-bold">{t("Volumes")}</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[400px]"><thead><tr><th className="th">{t("Station")}</th><th className="th">{t("Bestandssysteem")}</th><th className="th">{t("Totaal")}</th><th className="th">{t("Vrij")}</th></tr></thead>
              <tbody>{asRows(inventory.volumes).map((volume, index) => <tr key={index}>
                <td className="td">{[volume.driveLetter, volume.label].filter(Boolean).map(text).join(" · ") || na}</td>
                <td className="td">{text(volume.fileSystem) || na}</td><td className="td">{formatBytes(volume.totalBytes) || na}</td><td className="td">{formatBytes(volume.freeBytes) || na}</td>
              </tr>)}
              {!asRows(inventory.volumes).length && <tr><td className="td text-mu" colSpan={4}>{t("Geen volumes gevonden.")}</td></tr>}</tbody>
            </table>
          </div>
        </section>

        <section id="netwerk" className="card">
          <p className="section-kicker">{t("Netwerk")}</p><h3 className="font-semibold">{t("Netwerkadapters")}</h3>
          {networkRows.map((adapter, index) => (
            <div className="border-t border-ln py-3 first:border-0" key={index}>
              <strong>{text(adapter.name ?? adapter.description) || na}</strong>
              <SpecList t={t} entries={[
                [m("Type"), text(adapter.adapterType)],
                [m("MAC-adres"), text(adapter.macAddress)],
                [m("IP-adressen"), Array.isArray(adapter.ipAddresses) ? adapter.ipAddresses.map(text).join(", ") : na],
                [m("Verbinding"), typeof adapter.connected === "boolean" ? (adapter.connected ? t("Verbonden") : t("Niet verbonden")) : na],
                [m("Snelheid"), typeof adapter.speedBps === "number" ? `${(adapter.speedBps / 1_000_000).toFixed(0)} Mbps` : na],
              ]} />
            </div>
          ))}
          {!networkRows.length && <p className="text-sm text-mu">{t("Geen netwerkadapters gevonden.")}</p>}
        </section>

        <section id="grafisch" className="card">
          <p className="section-kicker">{t("Grafische hardware")}</p><h3 className="font-semibold">{t("GPU")}</h3>
          {asRows(inventory.gpu).map((gpu, index) => <div className="border-t border-ln py-3 first:border-0" key={index}>
            <strong>{text(gpu.name) || na}</strong>
            <SpecList t={t} entries={[
              [m("Fabrikant"), text(gpu.manufacturer)],
              [m("Videogeheugen"), formatBytes(gpu.videoMemoryBytes)],
              [m("Driver-versie"), text(gpu.driverVersion)],
            ]} />
          </div>)}
          {!asRows(inventory.gpu).length && <p className="text-sm text-mu">{t("Geen grafische adapters gevonden.")}</p>}
        </section>

        <section id="software" className="card xl:col-span-2">
          <p className="section-kicker">{t("Software-inventarisatie")}</p><h3 className="font-semibold">{t("Geïnstalleerde software ({n})", { n: software.length })}</h3>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[980px]"><thead><tr>
              <th className="th">{t("Naam")}</th><th className="th">{t("Fabrikant")}</th><th className="th">{t("Versie")}</th><th className="th">{t("Installatiedatum")}</th><th className="th">{t("Locatie")}</th><th className="th">{t("Categorie")}</th>
            </tr></thead><tbody>
              {software.map((program) => <tr key={program.id}>
                <td className="td"><Link href={`/infrastructure/software/${program.id}`} className="text-ac hover:underline">{program.name}</Link></td><td className="td">{program.publisher ?? "—"}</td><td className="td">{program.version ?? "—"}</td>
                <td className="td">{program.install_date ?? "—"}</td><td className="td break-all">{program.install_location ?? "—"}</td><td className="td">{program.category ?? "—"}</td>
              </tr>)}
              {!software.length && <tr><td className="td text-mu" colSpan={6}>{t("Geen software-inventaris beschikbaar.")}</td></tr>}
            </tbody></table>
          </div>
        </section>

        <section id="geschiedenis" className="card xl:col-span-2">
          <p className="section-kicker">{t("Inventarisatiegeschiedenis")}</p><h3 className="font-semibold">{t("Scans ({n})", { n: scans.length })}</h3>
          <div className="overflow-x-auto"><table className="w-full min-w-[520px]"><thead><tr>
            <th className="th">{t("Datum")}</th><th className="th">{t("Bron")}</th><th className="th">{t("Software-items")}</th><th className="th">{t("Waarschuwingen")}</th>
          </tr></thead><tbody>
            {scans.map((scan) => <tr key={scan.id}>
              <td className="td">{formatDate(t, scan.scanned_at)}</td><td className="td">{t(inventorySource(scan.source))}</td>
              <td className="td">{scan.software_count}</td><td className="td">{Array.isArray(scan.warnings) ? scan.warnings.join(" ") || t("Geen") : t("Geen")}</td>
            </tr>)}
            {!scans.length && <tr><td className="td text-mu" colSpan={4}>{t("Nog geen inventarisaties geregistreerd.")}</td></tr>}
          </tbody></table></div>
        </section>

        <section id="agent" className="card xl:col-span-2">
          <p className="section-kicker">{t("Koppeling")}</p><h3 className="font-semibold">{t("Agent")}</h3>
          {agent ? <SpecList t={t} entries={[
            [m("Versie"), agent.agent_version ?? t("Onbekend")],
            [m("Aangesloten"), formatDate(t, agent.connected_at)],
            [m("Laatste contact"), agent.last_used_at ? formatDate(t, agent.last_used_at) : t("Nog niet")],
          ]} /> : <p className="text-sm text-mu">{t("Dit apparaat heeft geen eigen sleutel en stuurt zelf niets.")}{hardware.source === "agent" ? ` ${t("De gegevens hierboven zijn eerder door een agent gelezen.")}` : ""}</p>}
          {environment === "production" && role === "admin" && <p className="mt-3"><Link className="btn" href={agent ? "/integrations" : `/integrations?apparaat=${id}`}>{agent ? t("Sleutel beheren") : t("Agent aansluiten")}</Link></p>}
        </section>
      </div>
    </>
  );
}
