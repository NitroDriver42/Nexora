import Link from "next/link";
import HardwareCreateForm from "../../hardware/HardwareCreateForm";
import Status, { HealthStatus } from "@/components/Status";
import { agentAccepts, connectMethods, parseCategory, signalText, type MethodKey } from "@/lib/connect";
import { HARDWARE_CATEGORIES } from "@/lib/hardware";
import { toHealth } from "@/lib/health";
import { relativeTime } from "@/lib/monitoring-status";
import { getContext } from "@/lib/org";
import { requestOrigin } from "@/lib/origin";
import { deviceHref } from "@/lib/routes";
import { canEdit } from "@/lib/types";
import { createManualHardware } from "../../hardware/actions";

const when = (iso: string | null) => iso
  ? <time dateTime={iso} title={new Date(iso).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })}>{relativeTime(iso)}</time>
  : <span className="text-mu">Nog niet</span>;

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ categorie?: string | string[] }> }) {
  const category = parseCategory((await searchParams).categorie);
  const { supabase, orgId, role, environment } = await getContext();
  const [agentsResult, signalsResult] = await Promise.all([
    supabase.rpc("agent_overview", { p_org: orgId }),
    supabase.rpc("device_identity_signals", { p_org: orgId }),
  ]);
  if (agentsResult.error) throw new Error(agentsResult.error.message);
  if (signalsResult.error) throw new Error(signalsResult.error.message);
  const agents = agentsResult.data ?? [];
  const signals = signalsResult.data ?? [];
  const healthResult = agents.length ? await supabase.from("device_overview").select("id,health").eq("org_id", orgId).in("id", agents.map((agent) => agent.component_id)) : { data: [], error: null };
  if (healthResult.error) throw new Error(healthResult.error.message);
  const health = new Map((healthResult.data ?? []).map((row) => [row.id, toHealth(row.health)]));
  const editor = canEdit(role);
  const production = environment === "production";
  const origin = await requestOrigin();

  const tokenLink = role === "admin"
    ? <Link href="/integrations" className="text-ac underline">Maak een token bij Integraties</Link>
    : <>Vraag een beheerder om een token</>;
  const steps: Partial<Record<MethodKey, React.ReactNode>> = {
    agent: <ol className="mt-2 list-decimal space-y-1 pl-5">
      <li>Staat het apparaat nog niet in de inventaris? {editor ? <a href="#handmatig" className="text-ac underline">Registreer het eerst</a> : "Laat het eerst registreren"}; een naam is genoeg, de agent vult de rest aan.</li>
      <li>{tokenLink}. Het token geldt voor één apparaat en werkt één keer.</li>
      <li>Zet <span className="mono">nexora-agent.exe</span> op de computer en start in PowerShell, als administrator:
        <pre className="mono mt-1 overflow-x-auto rounded-[var(--r-sm)] border border-ln bg-sf2 p-2 text-xs" tabIndex={0} aria-label="Installatieopdracht">{`.\\nexora-agent.exe install --server ${origin}`}</pre>
        {!agentAccepts(origin) && <span className="text-da">De agent weigert dit adres: hij verstuurt gegevens alleen via https. Open NEXORA via het https-adres.</span>}
      </li>
    </ol>,
    api: <p className="mt-2">{role === "admin" ? <Link href="/integrations" className="text-ac underline">Maak een API-sleutel bij Integraties</Link> : "Vraag een beheerder om een API-sleutel"}. Het formaat staat in <span className="mono">docs/INTEGRATIE.md</span>.</p>,
    collector: <p className="mt-2"><Link href="/infrastructure/network-scan" className="text-ac underline">Naar Netwerkdetectie</Link></p>,
    manual: editor ? <p className="mt-2"><a href="#handmatig" className="text-ac underline">Naar het formulier</a></p> : undefined,
  };

  return (
    <div className="space-y-4">
      <section className="panel" aria-labelledby="aansluiten">
        <div className="panel-head"><h2 id="aansluiten" className="text-sm font-semibold">Apparaat aansluiten</h2></div>
        <div className="panel-body text-sm">
          <p id="soort" className="font-medium">Wat voor apparaat is het?</p>
          <nav aria-labelledby="soort" className="mt-2 flex flex-wrap gap-x-4 gap-y-2 border-b border-ln pb-3">
            {HARDWARE_CATEGORIES.map((item) => <Link key={item.value} href={`/infrastructure/discovery?categorie=${item.value}`} scroll={false} aria-current={item.value === category ? "true" : undefined}
              className={item.value === category ? "border-b-2 border-ac font-semibold" : "text-mu hover:text-ink"}>{item.label}</Link>)}
          </nav>
          {!production && <p className="mt-3 text-mu">In de demo-omgeving worden geen echte apparaten aangesloten. Schakel naar Productie om dit uit te voeren.</p>}
          <dl className="divide-y divide-ln">
            {connectMethods(category).map((method) => <div key={method.key} className="grid grid-cols-[minmax(0,1fr)] gap-1 py-3 md:grid-cols-[14rem_minmax(0,1fr)]">
              <dt className={method.available ? "font-semibold" : "font-semibold text-mu"}>{method.title}</dt>
              <dd><p className="text-mu">{method.text}</p>{method.available && production && steps[method.key]}</dd>
            </div>)}
          </dl>
        </div>
      </section>

      {signals.length > 0 && <section className="panel" aria-labelledby="dubbel">
        <div className="panel-head"><h2 id="dubbel" className="text-sm font-semibold">Mogelijk dubbel of verwisseld ({signals.length})</h2></div>
        <p className="px-4 py-3 text-sm text-mu">NEXORA voegt niets samen en verplaatst geen gegevens. Beoordeel zelf of het om hetzelfde apparaat gaat.</p>
        <div className="overflow-x-auto"><table className="data-table">
          <thead><tr><th scope="col">Signaal</th><th scope="col">Waarde</th><th scope="col">Apparaten</th></tr></thead>
          <tbody>{signals.map((signal) => <tr key={`${signal.kind}-${signal.value}-${signal.component_ids[0]}`}>
            <td>{signalText(signal.kind).label}<span className="sub">{signalText(signal.kind).advice}</span></td>
            <td className="mono text-xs">{signal.value}</td>
            <td>{signal.component_ids.map((id, index) => <Link key={id} href={deviceHref(id)} className="mr-3 inline-block whitespace-nowrap">{signal.component_names[index]}</Link>)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>}

      <section className="panel" aria-labelledby="agents">
        <div className="panel-head"><h2 id="agents" className="text-sm font-semibold">Aangesloten apparaten ({agents.length})</h2>{role === "admin" && production && <Link href="/integrations">Sleutels beheren</Link>}</div>
        <div className="overflow-x-auto"><table className="data-table">
          <thead><tr><th scope="col">Apparaat</th><th scope="col">Status</th><th scope="col">Agentversie</th><th scope="col">Aangesloten</th><th scope="col">Laatste contact</th><th scope="col">Laatste inventaris</th></tr></thead>
          <tbody>
            {agents.map((agent) => <tr key={agent.component_id}>
                <th scope="row" className="font-medium"><Link href={deviceHref(agent.component_id)}>{agent.component_name}</Link></th>
                <td>{agent.last_used_at ? <HealthStatus health={health.get(agent.component_id) ?? "unmeasured"} /> : <Status severity="unknown" label="Wacht op eerste contact" />}</td>
                <td>{agent.agent_version ?? <span className="text-mu">Onbekend</span>}</td>
                <td>{new Date(agent.connected_at).toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Amsterdam" })}</td>
                <td>{when(agent.last_used_at)}</td><td>{when(agent.last_inventory_at)}</td>
              </tr>)}
            {!agents.length && <tr><td colSpan={6} className="text-mu">Nog geen apparaten met een eigen sleutel.</td></tr>}
          </tbody>
        </table></div>
      </section>

      {editor ? <div id="handmatig"><HardwareCreateForm key={category} action={createManualHardware} initialCategory={category} /></div>
        : <p className="text-sm text-mu">Alleen beheerders en engineers kunnen apparaten registreren.</p>}
    </div>
  );
}
