import Link from "next/link";
import HardwareScanner from "../../hardware/HardwareScanner";
import HardwareCreateForm from "../../hardware/HardwareCreateForm";
import { getContext } from "@/lib/org";
import { canEdit } from "@/lib/types";
import { createManualHardware, saveDetectedHardware, deactivateHardwareAgent, activateHardwareAgent } from "../../hardware/actions";

type Agent = {
  id: string;
  component_id: string;
  version: string;
  enabled: boolean;
  last_seen_at: string;
};

type HardwareScan = { component_id: string; last_scanned_at: string | null };
type Device = { id: string; name: string; os_or_version: string | null };

function dateLabel(value: string | null): string {
  return value ? new Date(value).toLocaleString("nl-NL") : "Nog niet geïnventariseerd";
}

export default async function DiscoveryPage() {
  const { supabase, orgId, role } = await getContext();
  const [agentsResult, scansResult] = await Promise.all([
    supabase.from("hardware_agents").select("id, component_id, version, enabled, last_seen_at")
      .eq("org_id", orgId).order("last_seen_at", { ascending: false }),
    supabase.from("hardware_inventory").select("component_id, last_scanned_at").eq("org_id", orgId).eq("source", "agent"),
  ]);
  if (agentsResult.error) throw new Error(agentsResult.error.message);
  if (scansResult.error) throw new Error(scansResult.error.message);
  const agents = (agentsResult.data ?? []) as Agent[];
  const componentIds = [...new Set(agents.map((agent) => agent.component_id))];
  const devicesResult = componentIds.length
    ? await supabase.from("components").select("id, name, os_or_version").eq("org_id", orgId).in("id", componentIds)
    : { data: [], error: null };
  if (devicesResult.error) throw new Error(devicesResult.error.message);
  const devices = new Map(((devicesResult.data ?? []) as Device[]).map((device) => [device.id, device]));
  const scans = new Map(((scansResult.data ?? []) as HardwareScan[]).map((scan) => [scan.component_id, scan.last_scanned_at]));
  const editor = canEdit(role);

  return (
    <div className="space-y-4">
      {editor && <div className="grid items-start gap-4 xl:grid-cols-2"><HardwareScanner onSave={saveDetectedHardware} /><div id="handmatig"><HardwareCreateForm action={createManualHardware} /></div></div>}
      <section className="card">
        <div className="page-heading">
          <div><p className="section-kicker">Agentregister</p><h2>Detectie en agents</h2><p className="text-sm text-mu">Toegang is geregistreerd; de lokale agent is niet permanent verbonden.</p></div>
          <span className="tag">{agents.length} agents</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px]"><thead><tr>
            <th className="th">Apparaat</th><th className="th">Besturingssysteem</th><th className="th">Versie</th>
            <th className="th">Toegang</th><th className="th">Laatste synchronisatie</th><th className="th">Laatste inventarisatie</th>
            {editor && <th className="th">Actie</th>}
          </tr></thead><tbody>
            {agents.map((agent) => {
              const device = devices.get(agent.component_id);
              return <tr key={agent.id}>
                <td className="td"><Link className="font-bold text-ac hover:underline" href={`/infrastructure/environment/${agent.component_id}`}>{device?.name ?? "Onbekend apparaat"}</Link></td>
                <td className="td">{device?.os_or_version ?? "Niet geregistreerd"}</td>
                <td className="td">{agent.version}</td>
                <td className="td"><span className={`tag ${agent.enabled ? "" : "tag-da"}`}>{agent.enabled ? "Ingeschakeld" : "Uitgeschakeld"}</span><span className="mt-1 block text-xs text-mu">Geen live-status beschikbaar</span></td>
                <td className="td">{dateLabel(agent.last_seen_at)}</td>
                <td className="td">{dateLabel(scans.get(agent.component_id) ?? null)}</td>
                {editor && <td className="td">
                  <form action={agent.enabled ? deactivateHardwareAgent : activateHardwareAgent}>
                    <input type="hidden" name="agent_id" value={agent.id} />
                    <button className={agent.enabled ? "btn text-da" : "btn"}>{agent.enabled ? "Deactiveren" : "Activeren"}</button>
                  </form>
                </td>}
              </tr>;
            })}
            {!agents.length && <tr><td className="td text-mu" colSpan={editor ? 7 : 6}>Er zijn nog geen lokale agents geregistreerd.</td></tr>}
          </tbody></table>
        </div>
      </section>
      <section className="card">
        <p className="section-kicker">Installatie en synchronisatie</p><h2>Lokale agent</h2>
        <p className="mt-2 text-sm text-mu">Start de read-only Windows-agent op dezelfde pc als NEXORA. Een synchronisatie wordt alleen gestart wanneer een bevoegde gebruiker een scan uitvoert en de gegevens bevestigt.</p>
        <pre className="mt-3 overflow-x-auto rounded-lg border border-ln bg-bg p-3 text-sm"><code>py -3 agent\nexora_agent.py --origin http://localhost:3000</code></pre>
        <p className="mt-3 text-sm text-mu">Geplande scans en continue verbindingsmonitoring zijn niet beschikbaar in de huidige lokale agentfase; er is daarom geen automatische synchronisatieknop.</p>
        <p className="mt-2 text-sm"><Link className="text-ac underline" href="/infrastructure/environment?hardware=1">Bekijk de hardware-inventaris</Link></p>
      </section>
      {!editor && <p className="text-sm text-mu">Alleen beheerders en engineers kunnen een scan starten of agenttoegang wijzigen.</p>}
    </div>
  );
}
