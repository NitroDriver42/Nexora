import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext } from "@/lib/org";
import { HARDWARE_CATEGORIES } from "@/lib/hardware";
import { canEdit } from "@/lib/types";
import { activateHardwareAgent, deactivateHardwareAgent, updateManualHardware } from "@/app/(app)/hardware/actions";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as JsonRecord : {};
}

function asRows(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => typeof item === "object" && item !== null && !Array.isArray(item)) : [];
}

function text(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "Niet beschikbaar";
}

function inputValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function formatBytes(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Niet beschikbaar";
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(0)} MB`;
  return `${(value / 1024 ** 3).toFixed(1)} GB`;
}

function formatDate(value: string | null): string {
  if (!value) return "Nog niet geïnventariseerd";
  return new Date(value).toLocaleString("nl-NL");
}

function SpecList({ entries }: { entries: [string, string][] }) {
  return (
    <dl className="hardware-spec-grid">
      {entries.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Niet beschikbaar"}</dd></div>)}
    </dl>
  );
}

export default async function HardwareDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, orgId, role } = await getContext();
  const { data: hardware, error: hardwareError } = await supabase.from("hardware_inventory")
    .select("id, component_id, agent_id, category, source, inventory, last_scanned_at, updated_at")
    .eq("org_id", orgId).eq("component_id", id).maybeSingle();
  if (hardwareError) throw new Error(hardwareError.message);
  if (!hardware) return <section className="card text-sm">
    <h3 className="font-semibold">Nog geen hardwaregegevens</h3>
    <p className="mt-1 text-mu">Voor dit apparaat zijn geen processor-, geheugen- of schijfgegevens vastgelegd. Die komen binnen via de lokale agent of een handmatige registratie.</p>
    {canEdit(role) && <p className="mt-3"><Link className="btn" href="/infrastructure/discovery#handmatig">Hardware registreren</Link></p>}
  </section>;

  const [componentResult, softwareResult, scansResult, agentResult] = await Promise.all([
    supabase.from("components").select("id, name, hostname, vendor, model, os_or_version, status, last_seen_at")
      .eq("org_id", orgId).eq("id", id).maybeSingle(),
    supabase.from("software_inventory").select("id, name, publisher, version, install_date, install_location, category, inventoried_at")
      .eq("org_id", orgId).eq("component_id", id).order("name"),
    supabase.from("inventory_scans").select("id, source, software_count, warnings, scanned_at")
      .eq("org_id", orgId).eq("component_id", id).order("scanned_at", { ascending: false }).limit(25),
    hardware.agent_id
      ? supabase.from("hardware_agents").select("id, agent_uid, version, enabled, last_seen_at")
          .eq("org_id", orgId).eq("id", hardware.agent_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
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
  const categoryLabel = HARDWARE_CATEGORIES.find((item) => item.value === hardware.category)?.label ?? hardware.category;
  const canEditHardware = canEdit(role);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-mu">{[categoryLabel, component.vendor, component.model].filter(Boolean).join(" · ")}</span>
        <span className="tag">{hardware.source === "agent" ? (agent?.enabled ? "Agent toegang actief" : "Agent uitgeschakeld") : hardware.source === "demo" ? "Fictief demo-apparaat" : "Handmatig geregistreerd"}</span>
      </div>

      <nav className="hardware-tabs mt-4" aria-label="Hardwaredetails">
        {["overzicht", "hardware", "processor", "geheugen", "opslag", "netwerk", "grafisch", "software", "geschiedenis", "agent"].map((tab) =>
          <a href={`#${tab}`} key={tab}>{tab[0].toUpperCase() + tab.slice(1)}</a>)}
      </nav>

      {hardware.source === "manual" && canEditHardware && <section className="card">
        <p className="section-kicker">Handmatig geregistreerd</p><h3 className="font-semibold">Hardwaregegevens bewerken</h3>
        <form action={updateManualHardware} className="form-grid mt-3 text-sm">
          <input type="hidden" name="id" value={id} />
          <label>Naam<input name="name" required maxLength={120} defaultValue={component.name} className="input mt-1" /></label>
          <label>Categorie<select name="category" defaultValue={hardware.category} className="input mt-1">{HARDWARE_CATEGORIES.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
          <label>Hostname<input name="hostname" maxLength={120} defaultValue={inputValue(system.hostname ?? component.hostname)} className="input mt-1" /></label>
          <label>Fabrikant<input name="manufacturer" maxLength={200} defaultValue={inputValue(system.manufacturer ?? component.vendor)} className="input mt-1" /></label>
          <label>Model<input name="model" maxLength={200} defaultValue={inputValue(system.model ?? component.model)} className="input mt-1" /></label>
          <label>Serienummer<input name="serialNumber" maxLength={200} defaultValue={inputValue(system.serialNumber)} className="input mt-1" /></label>
          <label>Systeem-UUID<input name="uuid" maxLength={100} defaultValue={inputValue(system.uuid)} className="input mt-1" /></label>
          <label>Besturingssysteem<input name="operatingSystem" maxLength={200} defaultValue={inputValue(system.operatingSystem)} className="input mt-1" /></label>
          <label>OS-versie<input name="osVersion" maxLength={100} defaultValue={inputValue(system.osVersion)} className="input mt-1" /></label>
          <label>BIOS-versie<input name="biosVersion" maxLength={200} defaultValue={inputValue(system.biosVersion)} className="input mt-1" /></label>
          <label>Firmwareversie<input name="firmwareVersion" maxLength={200} defaultValue={inputValue(system.firmwareVersion)} className="input mt-1" /></label>
          <label>Beheer-IP-adres<input name="managementIpAddress" maxLength={45} defaultValue={inputValue(system.managementIpAddress ?? (Array.isArray(firstNetwork.ipAddresses) ? firstNetwork.ipAddresses[0] : ""))} className="input mt-1" /></label>
          <label>MAC-adres<input name="macAddress" maxLength={40} defaultValue={inputValue(firstNetwork.macAddress)} className="input mt-1" /></label>
          <label>Processormodel<input name="processorModel" maxLength={300} defaultValue={inputValue(processor.model)} className="input mt-1" /></label>
          <label>CPU-cores<input name="processorCores" type="number" min={0} max={4096} step={1} defaultValue={inputValue(processor.physicalCores)} className="input mt-1" /></label>
          <label>Geheugen (GB)<input name="memoryGb" type="number" min={0} max={2048} step="any" defaultValue={typeof memory.totalBytes === "number" ? String(memory.totalBytes / 1024 ** 3) : ""} className="input mt-1" /></label>
          <label>Opslag (GB)<input name="storageGb" type="number" min={0} max={100000} step="any" defaultValue={typeof firstDisk.sizeBytes === "number" ? String(firstDisk.sizeBytes / 1024 ** 3) : ""} className="input mt-1" /></label>
          <label className="md:col-span-2">Notities<textarea name="notes" maxLength={2000} defaultValue={inputValue(system.notes)} className="input mt-1 min-h-20" /></label>
          <button className="btn-primary self-start">Hardware opslaan</button>
        </form>
      </section>}

      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        <section id="overzicht" className="card">
          <p className="section-kicker">Overzicht</p><h3 className="font-semibold">Apparaatstatus</h3>
          <SpecList entries={[
            ["Status", component.status],
            ["Laatst bijgewerkt", formatDate(hardware.last_scanned_at ?? hardware.updated_at)],
            ["Besturingssysteem", [system.operatingSystem, system.osVersion, system.osBuild].filter(Boolean).map(text).join(" ")],
            ["Systeemarchitectuur", text(system.architecture)],
            ["Installatiedatum", text(system.installDate)],
          ]} />
        </section>

        <section id="hardware" className="card">
          <p className="section-kicker">Hardware</p><h3 className="font-semibold">Systeem en firmware</h3>
          <SpecList entries={[
            ["Fabrikant", text(system.manufacturer ?? component.vendor)],
            ["Model", text(system.model ?? component.model)],
            ["Computernaam", text(system.hostname ?? component.hostname)],
            ["Serienummer", text(system.serialNumber)],
            ["Systeem-UUID", text(system.uuid)],
            ["BIOS-fabrikant", text(system.biosManufacturer)],
            ["BIOS-versie", text(system.biosVersion)],
            ["Moederbordfabrikant", text(system.baseboardManufacturer)],
            ["Moederbordmodel", text(system.baseboardModel)],
            ["Firmwareversie", text(system.firmwareVersion)],
            ["Notities", text(system.notes)],
          ]} />
        </section>

        <section id="processor" className="card">
          <p className="section-kicker">Processor</p><h3 className="font-semibold">CPU</h3>
          <SpecList entries={[
            ["Fabrikant", text(processor.manufacturer)],
            ["Model", text(processor.model)],
            ["Fysieke cores", text(processor.physicalCores)],
            ["Logische processors", text(processor.logicalProcessors)],
            ["Maximale kloksnelheid", typeof processor.maxClockMhz === "number" ? `${processor.maxClockMhz} MHz` : "Niet beschikbaar"],
            ["Architectuur", text(processor.architecture)],
          ]} />
        </section>

        <section id="geheugen" className="card">
          <p className="section-kicker">Geheugen</p><h3 className="font-semibold">RAM</h3>
          <SpecList entries={[
            ["Totaal", formatBytes(memory.totalBytes)],
            ["Beschikbaar tijdens scan", formatBytes(memory.availableBytes)],
            ["Type", text(memory.type)],
            ["Snelheid", typeof memory.speedMhz === "number" ? `${memory.speedMhz} MHz` : "Niet beschikbaar"],
            ["Geheugenslots gebruikt", text(memory.slotsUsed)],
            ["Geheugenslots totaal", text(memory.slotsTotal)],
          ]} />
        </section>

        <section id="opslag" className="card">
          <p className="section-kicker">Opslag</p><h3 className="font-semibold">Fysieke schijven</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[400px]"><thead><tr><th className="th">Fabrikant / model</th><th className="th">Type</th><th className="th">Capaciteit</th></tr></thead>
              <tbody>{asRows(inventory.storage).map((disk, index) => <tr key={index}>
                <td className="td">{[disk.manufacturer, disk.model].filter(Boolean).map(text).join(" ") || "Niet beschikbaar"}</td>
                <td className="td">{text(disk.mediaType)}</td><td className="td">{formatBytes(disk.sizeBytes)}</td>
              </tr>)}
              {!asRows(inventory.storage).length && <tr><td className="td text-mu" colSpan={3}>Geen fysieke schijven gevonden.</td></tr>}</tbody>
            </table>
          </div>
          <h3 className="mt-4 text-sm font-bold">Volumes</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[400px]"><thead><tr><th className="th">Station</th><th className="th">Bestandssysteem</th><th className="th">Totaal</th><th className="th">Vrij</th></tr></thead>
              <tbody>{asRows(inventory.volumes).map((volume, index) => <tr key={index}>
                <td className="td">{[volume.driveLetter, volume.label].filter(Boolean).map(text).join(" · ") || "Niet beschikbaar"}</td>
                <td className="td">{text(volume.fileSystem)}</td><td className="td">{formatBytes(volume.totalBytes)}</td><td className="td">{formatBytes(volume.freeBytes)}</td>
              </tr>)}
              {!asRows(inventory.volumes).length && <tr><td className="td text-mu" colSpan={4}>Geen volumes gevonden.</td></tr>}</tbody>
            </table>
          </div>
        </section>

        <section id="netwerk" className="card">
          <p className="section-kicker">Netwerk</p><h3 className="font-semibold">Netwerkadapters</h3>
          {networkRows.map((adapter, index) => (
            <div className="border-t border-ln py-3 first:border-0" key={index}>
              <strong>{text(adapter.name ?? adapter.description)}</strong>
              <SpecList entries={[
                ["Type", text(adapter.adapterType)],
                ["MAC-adres", text(adapter.macAddress)],
                ["IP-adressen", Array.isArray(adapter.ipAddresses) ? adapter.ipAddresses.map(text).join(", ") : "Niet beschikbaar"],
                ["Verbinding", typeof adapter.connected === "boolean" ? (adapter.connected ? "Verbonden" : "Niet verbonden") : "Niet beschikbaar"],
                ["Snelheid", typeof adapter.speedBps === "number" ? `${(adapter.speedBps / 1_000_000).toFixed(0)} Mbps` : "Niet beschikbaar"],
              ]} />
            </div>
          ))}
          {!networkRows.length && <p className="text-sm text-mu">Geen netwerkadapters gevonden.</p>}
        </section>

        <section id="grafisch" className="card">
          <p className="section-kicker">Grafische hardware</p><h3 className="font-semibold">GPU</h3>
          {asRows(inventory.gpu).map((gpu, index) => <div className="border-t border-ln py-3 first:border-0" key={index}>
            <strong>{text(gpu.name)}</strong>
            <SpecList entries={[
              ["Fabrikant", text(gpu.manufacturer)],
              ["Videogeheugen", formatBytes(gpu.videoMemoryBytes)],
              ["Driver-versie", text(gpu.driverVersion)],
            ]} />
          </div>)}
          {!asRows(inventory.gpu).length && <p className="text-sm text-mu">Geen grafische adapters gevonden.</p>}
        </section>

        <section id="software" className="card xl:col-span-2">
          <p className="section-kicker">Software-inventarisatie</p><h3 className="font-semibold">Geïnstalleerde software ({software.length})</h3>
          <div className="max-h-[520px] overflow-auto">
            <table className="w-full min-w-[980px]"><thead><tr>
              <th className="th">Naam</th><th className="th">Fabrikant</th><th className="th">Versie</th><th className="th">Installatiedatum</th><th className="th">Locatie</th><th className="th">Categorie</th>
            </tr></thead><tbody>
              {software.map((program) => <tr key={program.id}>
                <td className="td"><Link href={`/infrastructure/software/${program.id}`} className="text-ac hover:underline">{program.name}</Link></td><td className="td">{program.publisher ?? "—"}</td><td className="td">{program.version ?? "—"}</td>
                <td className="td">{program.install_date ?? "—"}</td><td className="td break-all">{program.install_location ?? "—"}</td><td className="td">{program.category ?? "—"}</td>
              </tr>)}
              {!software.length && <tr><td className="td text-mu" colSpan={6}>Geen software-inventaris beschikbaar.</td></tr>}
            </tbody></table>
          </div>
        </section>

        <section id="geschiedenis" className="card xl:col-span-2">
          <p className="section-kicker">Inventarisatiegeschiedenis</p><h3 className="font-semibold">Scans ({scans.length})</h3>
          <div className="overflow-x-auto"><table className="w-full min-w-[520px]"><thead><tr>
            <th className="th">Datum</th><th className="th">Bron</th><th className="th">Software-items</th><th className="th">Waarschuwingen</th>
          </tr></thead><tbody>
            {scans.map((scan) => <tr key={scan.id}>
              <td className="td">{formatDate(scan.scanned_at)}</td><td className="td">{scan.source === "agent" ? "Agent" : "Handmatig"}</td>
              <td className="td">{scan.software_count}</td><td className="td">{Array.isArray(scan.warnings) ? scan.warnings.join(" ") || "Geen" : "Geen"}</td>
            </tr>)}
            {!scans.length && <tr><td className="td text-mu" colSpan={4}>Nog geen inventarisaties geregistreerd.</td></tr>}
          </tbody></table></div>
        </section>

        <section id="agent" className="card xl:col-span-2">
          <p className="section-kicker">Lokale agent</p><h3 className="font-semibold">Agentstatus</h3>
          {agent ? <>
            <SpecList entries={[
              ["Status", agent.enabled ? "Toegang actief (agent bereikbaar wanneer lokaal gestart)" : "Toegang ingetrokken"],
              ["Agent-ID", agent.agent_uid],
              ["Versie", agent.version],
              ["Laatste synchronisatie", formatDate(agent.last_seen_at)],
            ]} />
            {canEditHardware && <form action={agent.enabled ? deactivateHardwareAgent : activateHardwareAgent} className="mt-3">
              <input type="hidden" name="agent_id" value={agent.id} />
              <button className={agent.enabled ? "btn text-da" : "btn"}>{agent.enabled ? "Agenttoegang intrekken" : "Agenttoegang herstellen"}</button>
            </form>}
          </> : <p className="text-sm text-mu">Dit apparaat is handmatig geregistreerd en heeft geen lokale agent.</p>}
        </section>
      </div>
    </>
  );
}
