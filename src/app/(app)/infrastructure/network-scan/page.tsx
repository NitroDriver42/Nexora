import { Fragment } from "react";
import Link from "next/link";
import ActionForm, { ActionButton, RowAction } from "@/components/ActionForm";
import Status from "@/components/Status";
import { CANDIDATE_FILTERS, INTERVALS, LINK_FILTERS, MATCH_TEXT, METHODS, SCAN_STATUS, agentAtLeast, allowedLocally, contactLost, hostCount, intervalText, parseFilter, parseLinkFilter, suggestName, type CandidateFilter, type LinkFilter } from "@/lib/discovery";
import { HARDWARE_CATEGORIES } from "@/lib/hardware";
import { logError } from "@/lib/log";
import { relativeTime } from "@/lib/monitoring-status";
import { getContext } from "@/lib/org";
import { deviceHref } from "@/lib/routes";
import { canEdit } from "@/lib/types";
import { isUuid } from "@/lib/validate";
import {
  acceptCandidate, addCollector, addScope, disableCollector, enableCollector, ignoreCandidate, linkCandidate, removeCollector, removeScope,
  requestScan, restoreCandidate, updateScope,
} from "./actions";
import LinksPanel, { type FoundLink } from "./LinksPanel";

type Collector = { id: string; component_id: string; enabled: boolean; local_subnets: string[] | null; snmp_subnets: string[] | null; last_contact_at: string | null; components: { name: string } | null };
type Scope = {
  id: string; collector_id: string; name: string; cidr: string; enabled: boolean; interval_minutes: number; rate_per_second: number;
  window_start: string | null; window_end: string | null; use_snmp: boolean; scan_requested_at: string | null;
};
type Scan = {
  id: string; scope_id: string | null; scope_name: string; cidr: string; trigger: string; status: string; hosts_total: number; hosts_probed: number;
  responders: number; new_candidates: number; error: string | null; started_at: string; finished_at: string | null;
};
type Candidate = {
  id: string; bucket: CandidateFilter; ip: string; mac_address: string | null; hostname: string | null; vendor: string | null; model: string | null; serial: string | null;
  sys_name: string | null; sys_descr: string | null; category: string | null; methods: string[]; first_seen_at: string; last_seen_at: string;
  collector_name: string | null; scope_name: string | null; component_id: string | null; component_name: string | null; match_kind: string | null; total: number;
};

const PAGE_SIZE = 50;
const EXE = '& "$env:ProgramFiles\\NEXORA Agent\\nexora-agent.exe"';
const link = "text-ac underline";
const hhmm = (time: string | null) => time?.slice(0, 5) ?? "";

function When({ iso }: { iso: string }) {
  return <time dateTime={iso} title={new Date(iso).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })}>{relativeTime(iso)}</time>;
}

function Command({ label, children }: { label: string; children: string }) {
  return <pre className="mono mt-1 overflow-x-auto rounded-[var(--r-sm)] border border-ln bg-sf2 p-2 text-xs" tabIndex={0} aria-label={label}>{children}</pre>;
}

function ScopeFields({ scope, prefix }: { scope?: Scope; prefix: string }) {
  return <>
    <div><label htmlFor={`${prefix}-name`}>Naam</label>
      <input id={`${prefix}-name`} name="name" required maxLength={80} defaultValue={scope?.name} placeholder="Bijvoorbeeld: kantoor Utrecht" className="input mt-1" /></div>
    <div><label htmlFor={`${prefix}-interval`}>Hoe vaak</label>
      <select id={`${prefix}-interval`} name="interval" defaultValue={scope?.interval_minutes ?? 1440} className="input mt-1">
        {INTERVALS.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}
      </select></div>
    <div><label htmlFor={`${prefix}-rate`}>Adressen per seconde</label>
      <input id={`${prefix}-rate`} name="rate" type="number" min={1} max={100} required defaultValue={scope?.rate_per_second ?? 20} className="input mt-1" /></div>
    <fieldset><legend>Alleen tussen (optioneel)</legend>
      <div className="mt-1 flex items-center gap-2">
        <input name="window_start" type="time" aria-label="Vanaf" defaultValue={hhmm(scope?.window_start ?? null)} className="input" />
        <span>en</span>
        <input name="window_end" type="time" aria-label="Tot" defaultValue={hhmm(scope?.window_end ?? null)} className="input" />
      </div></fieldset>
    <label className="flex items-center gap-2"><input type="checkbox" name="use_snmp" defaultChecked={scope?.use_snmp ?? true} />Ook uitlezen via SNMP</label>
  </>;
}

export default async function NetworkScanPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { supabase, orgId, role, environment } = await getContext();
  if (environment !== "production") return <section className="panel"><div className="panel-body text-sm">
    <h2 className="text-sm font-semibold">Netwerkdetectie werkt alleen in Productie</h2>
    <p className="mt-2 text-mu">Een collector zoekt apparaten in een echt netwerk. In de demo-omgeving wordt niets gescand en staan hier geen voorbeelden. Schakel bovenaan naar Productie om een collector in te stellen.</p>
  </div></section>;

  const params = await searchParams;
  const filter = parseFilter(params.toon);
  const pageNumber = Math.min(Math.max(Number.parseInt(String(params.pagina ?? "1"), 10) || 1, 1), 1000);
  const selectedId = typeof params.beoordeel === "string" && isUuid(params.beoordeel) ? params.beoordeel : null;
  const editingId = typeof params.wijzig === "string" ? params.wijzig : null;
  const linkFilter = parseLinkFilter(params.verbindingen);
  const linkId = typeof params.verbinding === "string" && isUuid(params.verbinding) ? params.verbinding : null;
  const editor = canEdit(role);
  const admin = role === "admin";

  const [collectorsResult, scopesResult, scansResult, countsResult, listResult, selectedResult, agentsResult, devicesResult, monitoredResult, ...linkResults] = await Promise.all([
    supabase.from("collectors").select("id,component_id,enabled,local_subnets,snmp_subnets,last_contact_at,components(name)").eq("org_id", orgId).order("created_at"),
    supabase.from("discovery_scopes").select("id,collector_id,name,cidr,enabled,interval_minutes,rate_per_second,window_start,window_end,use_snmp,scan_requested_at").eq("org_id", orgId).order("cidr"),
    supabase.from("discovery_scans").select("id,scope_id,scope_name,cidr,trigger,status,hosts_total,hosts_probed,responders,new_candidates,error,started_at,finished_at").eq("org_id", orgId).order("started_at", { ascending: false }).limit(20),
    supabase.rpc("candidate_counts", { p_org: orgId }),
    supabase.rpc("candidate_list", { p_org: orgId, p_filter: filter, p_limit: PAGE_SIZE, p_offset: (pageNumber - 1) * PAGE_SIZE }),
    selectedId ? supabase.rpc("candidate_list", { p_org: orgId, p_filter: filter, p_limit: 1, p_offset: 0, p_candidate: selectedId }) : null,
    admin ? supabase.rpc("agent_overview", { p_org: orgId }) : null,
    (selectedId || linkId) && editor ? supabase.from("components").select("id,name").eq("org_id", orgId).neq("status", "retired").order("name").limit(1000) : null,
    supabase.rpc("monitored_devices", { p_org: orgId }),
    ...LINK_FILTERS.map(([status]) => supabase.rpc("neighbour_list", { p_org: orgId, p_status: status })),
  ]);
  const failed = [collectorsResult, scopesResult, scansResult, countsResult, listResult, selectedResult, agentsResult, devicesResult, monitoredResult, ...linkResults].find((result) => result?.error);
  if (failed?.error) {
    await logError("discovery.load_failed", failed.error);
    throw new Error("Netwerkdetectie kon niet worden geladen.");
  }
  const collectors = (collectorsResult.data ?? []) as unknown as Collector[];
  const scopes = (scopesResult.data ?? []) as unknown as Scope[];
  const scans = (scansResult.data ?? []) as unknown as Scan[];
  const candidates = (listResult.data ?? []) as Candidate[];
  const selected = (selectedResult?.data?.[0] ?? null) as Candidate | null;
  const counts = new Map((countsResult.data ?? []).map((row) => [row.bucket, row.total]));
  const agents = (agentsResult?.data ?? []).filter((agent) => !collectors.some((c) => c.component_id === agent.component_id));
  const monitored = monitoredResult.data ?? [];
  const links = LINK_FILTERS.map((_, index) => (linkResults[index].data ?? []) as FoundLink[]);
  const linkCounts = Object.fromEntries(LINK_FILTERS.map(([key], index) => [key, links[index].length])) as Record<LinkFilter, number>;
  const total = candidates[0]?.total ?? 0;
  const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const collectorName = (id: string) => collectors.find((c) => c.id === id)?.components?.name ?? "Onbekend";
  const href = (next: { toon?: CandidateFilter; pagina?: number; beoordeel?: string; wijzig?: string; verbindingen?: LinkFilter; verbinding?: string }) => {
    const query = new URLSearchParams();
    if ((next.toon ?? filter) !== "nieuw") query.set("toon", next.toon ?? filter);
    if ((next.pagina ?? 1) > 1) query.set("pagina", String(next.pagina));
    if (next.beoordeel) query.set("beoordeel", next.beoordeel);
    if (next.wijzig) query.set("wijzig", next.wijzig);
    if ((next.verbindingen ?? linkFilter) !== "new") query.set("verbindingen", next.verbindingen ?? linkFilter);
    if (next.verbinding) query.set("verbinding", next.verbinding);
    return `/infrastructure/network-scan${query.size ? `?${query}` : ""}`;
  };

  const collectorStatus = (c: Collector) => !c.enabled ? <Status severity="unknown" label="Uitgezet" />
    : !c.last_contact_at ? <Status severity="unknown" label="Wacht op de computer" />
    : contactLost(c.last_contact_at) ? <Status severity="warning" label="Geen contact" />
    : <Status severity="ok" label="Actief" />;

  const scopeState = (s: Scope) => {
    const collector = collectors.find((c) => c.id === s.collector_id);
    const last = scans.find((scan) => scan.scope_id === s.id);
    if (!s.enabled) return <Status severity="unknown" label="Uitgezet" />;
    if (collector && allowedLocally(s.cidr, collector.local_subnets) === false) return <><Status severity="warning" label="Niet toegestaan op de computer" /><span className="sub">Voer daar de opdracht bij Collectors uit.</span></>;
    if (last?.status === "running") return <Status severity="info" label={`Bezig: ${last.hosts_probed} van ${last.hosts_total}`} />;
    if (s.scan_requested_at && (!last || s.scan_requested_at > last.started_at)) return <><Status severity="info" label="Aangevraagd" />{s.window_start && <span className="sub">Begint binnen het tijdvenster.</span>}</>;
    return last ? <>Laatst <When iso={last.started_at} /></> : <span className="text-mu">Nog niet gescand</span>;
  };

  return <div className="space-y-4">
    {selectedId && <section className="panel" aria-labelledby="beoordelen">
      <div className="panel-head"><h2 id="beoordelen" className="text-sm font-semibold">{selected ? `Gevonden op ${selected.ip}` : "Gevonden apparaat"}</h2><Link href={href({ pagina: pageNumber })}>Sluiten</Link></div>
      {!selected ? <p className="panel-body text-sm text-mu">Dit gevonden apparaat bestaat niet meer.</p> : <div className="panel-body grid grid-cols-1 gap-6 text-sm lg:grid-cols-2">
        <dl className="grid grid-cols-[8rem_minmax(0,1fr)] content-start gap-x-3 gap-y-1.5">
          {([["Naam", selected.sys_name ?? selected.hostname], ["MAC-adres", selected.mac_address], ["Fabrikant", selected.vendor], ["Model", selected.model], ["Serienummer", selected.serial],
            ["Omschrijving", selected.sys_descr], ["Gevonden via", selected.methods.map((m) => METHODS[m] ?? m).join(", ")], ["Subnet", selected.scope_name], ["Collector", selected.collector_name]] as const)
            .map(([label, text]) => <div key={label} className="contents"><dt className="text-mu">{label}</dt><dd className="break-words">{text || <span className="text-mu">Niet bekend</span>}</dd></div>)}
          <dt className="text-mu">Eerst gezien</dt><dd><When iso={selected.first_seen_at} /></dd>
          <dt className="text-mu">Laatst gezien</dt><dd><When iso={selected.last_seen_at} /></dd>
        </dl>
        {selected.bucket === "toegevoegd" && selected.component_id ? <div className="space-y-3">
          <p>Hoort bij <Link href={deviceHref(selected.component_id)} className={link}>{selected.component_name}</Link> in de inventaris.</p>
          <p className="text-mu">{monitored.some((item) => item.component_id === selected.component_id) ? "De collector meet dit apparaat elke minuut. Uitzetten kan op de pagina van het apparaat."
            : "De collector meet dit apparaat niet: het heeft een eigen agent, meten is uitgezet, of de collector of het subnet staat uit."}</p>
          {editor && <RowAction action={restoreCandidate} id={selected.id} label="Koppeling verbreken" busyLabel="Bezig…" confirm="De koppeling verbreken? Het apparaat zelf blijft in de inventaris." />}
        </div> : !editor ? <p className="text-mu">Alleen beheerders en engineers voegen gevonden apparaten toe.</p> : <div className="space-y-4">
          {selected.component_id && <p>Dit lijkt op <Link href={deviceHref(selected.component_id)} className={link}>{selected.component_name}</Link>: {MATCH_TEXT[selected.match_kind ?? ""] ?? "overeenkomst"}. Klopt dat, koppel het dan.</p>}
          <ActionForm action={linkCandidate} className="form-group space-y-3">
            <h3 className="font-semibold">Koppelen aan een bestaand apparaat</h3>
            <input type="hidden" name="id" value={selected.id} />
            <div><label htmlFor="link-component">Apparaat</label>
              <select id="link-component" name="component_id" required defaultValue={selected.component_id ?? ""} className="input mt-1">
                <option value="" disabled>Kies een apparaat</option>
                {(devicesResult?.data ?? []).map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}
              </select></div>
            <p className="text-xs text-mu">Alleen lege velden worden aangevuld.</p>
            <ActionButton className={selected.component_id ? "btn-primary" : "btn"}>Koppelen</ActionButton>
          </ActionForm>
          <ActionForm action={acceptCandidate} className="form-group space-y-3">
            <h3 className="font-semibold">Toevoegen als nieuw apparaat</h3>
            <input type="hidden" name="id" value={selected.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="accept-name">Naam</label><input id="accept-name" name="name" required maxLength={120} defaultValue={suggestName(selected)} className="input mt-1" /></div>
              <div><label htmlFor="accept-category">Soort</label>
                <select id="accept-category" name="category" required defaultValue={selected.category ?? ""} className="input mt-1">
                  <option value="" disabled>Kies een soort</option>
                  {HARDWARE_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select></div>
            </div>
            <ActionButton className={selected.component_id ? "btn" : "btn-primary"}>Toevoegen</ActionButton>
          </ActionForm>
          {selected.bucket === "genegeerd" ? <RowAction action={restoreCandidate} id={selected.id} label="Niet meer negeren" busyLabel="Bezig…" />
            : <RowAction action={ignoreCandidate} id={selected.id} label="Negeren" busyLabel="Bezig…" />}
        </div>}
      </div>}
    </section>}

    <section className="panel" aria-labelledby="gevonden">
      <div className="panel-head flex-wrap"><h2 id="gevonden" className="text-sm font-semibold">Gevonden apparaten</h2>
        <nav className="segmented max-w-full overflow-x-auto" aria-label="Toon gevonden apparaten">{CANDIDATE_FILTERS.map(([key, label]) =>
          <Link key={key} href={href({ toon: key })} aria-current={key === filter ? "true" : undefined} className="whitespace-nowrap">{label} ({counts.get(key) ?? 0})</Link>)}</nav></div>
      <p className="px-4 py-3 text-sm text-mu">Deze lijst staat los van de inventaris: niets hiervan telt mee tot iemand het toevoegt of koppelt. Daarna meet de collector het apparaat elke minuut.</p>
      <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
        <thead><tr><th scope="col">Adres</th><th scope="col">Naam</th><th scope="col">Fabrikant en model</th><th scope="col">Gevonden via</th><th scope="col">Laatst gezien</th><th scope="col">{filter === "nieuw" || filter === "genegeerd" ? "Subnet" : filter === "bekend" ? "Lijkt op" : "Apparaat"}</th><th scope="col"><span className="sr-only">Acties</span></th></tr></thead>
        <tbody>
          {candidates.map((c) => <tr key={c.id}>
            <th scope="row" className="mono font-medium">{c.ip}{c.mac_address && <span className="sub">{c.mac_address}</span>}</th>
            <td>{c.sys_name ?? c.hostname ?? <span className="text-mu">Onbekend</span>}</td>
            <td>{c.vendor || c.model ? <>{c.vendor}{c.model && <span className="sub">{c.model}</span>}</> : <span className="text-mu">Onbekend</span>}</td>
            <td>{c.methods.map((m) => METHODS[m] ?? m).join(", ")}</td>
            <td><When iso={c.last_seen_at} /></td>
            <td>{c.component_id ? <><Link href={deviceHref(c.component_id)}>{c.component_name}</Link>{c.match_kind && <span className="sub">{MATCH_TEXT[c.match_kind]}</span>}</> : c.scope_name ?? <span className="text-mu">Verwijderd</span>}</td>
            <td><Link href={href({ pagina: pageNumber, beoordeel: c.id })}>{editor && c.bucket !== "toegevoegd" ? "Beoordelen" : "Bekijken"}<span className="sr-only"> {c.ip}</span></Link></td>
          </tr>)}
          {!candidates.length && <tr><td colSpan={7} className="text-mu">{counts.size ? "Geen apparaten in deze lijst." : collectors.length ? "Er zijn nog geen apparaten gevonden." : <>Er is nog niets gezocht. Begin met <a href="#collectors" className={link}>een collector</a>.</>}</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && <nav className="flex items-center gap-4 border-t border-ln px-4 py-2 text-sm" aria-label="Pagina's">
        {pageNumber > 1 && <Link href={href({ pagina: pageNumber - 1 })} className={link}>Vorige</Link>}
        <span className="text-mu">Pagina {pageNumber} van {pages}</span>
        {pageNumber < pages && <Link href={href({ pagina: pageNumber + 1 })} className={link}>Volgende</Link>}
      </nav>}
    </section>

    <LinksPanel links={links[LINK_FILTERS.findIndex(([key]) => key === linkFilter)]} counts={linkCounts} filter={linkFilter} editor={editor} selected={linkId} devices={devicesResult?.data ?? []}
      href={(next) => href({ pagina: pageNumber, ...next })} when={(iso) => <When iso={iso} />} />

    <section className="panel" aria-labelledby="subnetten">
      <div className="panel-head"><h2 id="subnetten" className="text-sm font-semibold">Subnetten</h2></div>
      <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
        <thead><tr><th scope="col">Subnet</th><th scope="col">Collector</th><th scope="col">Rooster</th><th scope="col">Tempo</th><th scope="col">Stand</th>{admin && <th scope="col"><span className="sr-only">Acties</span></th>}</tr></thead>
        <tbody>
          {scopes.map((s) => <Fragment key={s.id}><tr>
            <th scope="row" className="font-medium">{s.name}<span className="sub mono">{s.cidr}</span></th>
            <td>{collectorName(s.collector_id)}</td>
            <td>{intervalText(s.interval_minutes)}{s.window_start && <span className="sub">tussen {hhmm(s.window_start)} en {hhmm(s.window_end)}</span>}</td>
            <td>{s.rate_per_second} per seconde<span className="sub">{hostCount(s.cidr)} adressen, {s.use_snmp ? "met" : "zonder"} SNMP</span></td>
            <td>{scopeState(s)}</td>
            {admin && <td><div className="flex flex-wrap items-start gap-3">
              {s.enabled && <RowAction action={requestScan} id={s.id} label="Nu scannen" busyLabel="Bezig…" className="text-xs text-ac hover:underline" />}
              <Link href={editingId === s.id ? href({}) : href({ wijzig: s.id })} scroll={false} className="text-xs">{editingId === s.id ? "Sluiten" : "Wijzigen"}<span className="sr-only"> {s.name}</span></Link>
              <RowAction action={removeScope} id={s.id} label="Verwijderen" busyLabel="Bezig…" className="text-xs text-da hover:underline" confirm={`${s.name} (${s.cidr}) niet meer scannen? Gevonden apparaten blijven staan.`} />
            </div></td>}
          </tr>
          {admin && editingId === s.id && <tr><td colSpan={6}>
            <ActionForm action={updateScope} className="grid gap-4 py-2 text-sm sm:grid-cols-2 lg:grid-cols-3" aria-label={`${s.name} wijzigen`}>
              <input type="hidden" name="id" value={s.id} />
              <ScopeFields scope={s} prefix={`s-${s.id}`} />
              <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={s.enabled} />Scannen staat aan</label>
              <div className="sm:col-span-2 lg:col-span-3"><ActionButton className="btn-primary">Opslaan</ActionButton></div>
            </ActionForm></td></tr>}
          </Fragment>)}
          {!scopes.length && <tr><td colSpan={admin ? 6 : 5} className="text-mu">{collectors.length ? "Er wordt nog niets gescand. Voeg een subnet toe." : "Er wordt niets gescand."}</td></tr>}
        </tbody>
      </table></div>
      {admin && collectors.length > 0 && <details className="border-t border-ln"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Subnet toevoegen</summary>
        <ActionForm action={addScope} className="grid gap-4 px-4 pb-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><label htmlFor="scope-collector">Collector</label>
            <select id="scope-collector" name="collector_id" className="input mt-1">{collectors.map((c) => <option key={c.id} value={c.id}>{c.components?.name}</option>)}</select></div>
          <div><label htmlFor="scope-cidr">Subnet</label><input id="scope-cidr" name="cidr" required maxLength={18} placeholder="192.168.1.0/24" className="input mono mt-1" /></div>
          <ScopeFields prefix="scope" />
          <div className="sm:col-span-2 lg:col-span-3">
            <p className="mb-3 text-xs text-mu">Alleen privéadressen, hoogstens 4096 per subnet. Scan alleen netwerken waarvoor je toestemming hebt.</p>
            <ActionButton className="btn-primary">Subnet toevoegen</ActionButton>
          </div>
        </ActionForm></details>}
    </section>

    <section className="panel" aria-labelledby="collectors">
      <div className="panel-head"><h2 id="collectors" className="text-sm font-semibold">Collectors</h2></div>
      <p className="px-4 py-3 text-sm text-mu">Een collector is een computer met de NEXORA Agent die het netwerk om zich heen onderzoekt. Hij scant alleen subnetten die hier staan én die op de computer zelf zijn toegestaan.</p>
      <div className="divide-y divide-ln border-t border-ln">
        {collectors.map((c) => {
          const own = scopes.filter((s) => s.collector_id === c.id).map((s) => s.cidr);
          const measured = monitored.filter((item) => item.collector_id === c.id).length;
          const version = agentsResult?.data?.find((agent) => agent.component_id === c.component_id)?.agent_version;
          const missing = own.some((cidr) => allowedLocally(cidr, c.local_subnets) !== true);
          return <div key={c.id} className="grid grid-cols-1 gap-3 p-4 text-sm lg:grid-cols-[16rem_minmax(0,1fr)]">
            <div className="space-y-1">
              <Link href={deviceHref(c.component_id)} className="font-semibold text-ac hover:underline">{c.components?.name ?? "Onbekend"}</Link>
              <div>{collectorStatus(c)}</div>
              {c.last_contact_at && <p className="text-xs text-mu">Laatste contact <When iso={c.last_contact_at} /></p>}
              {admin && <div className="flex gap-3 pt-1">
                {c.enabled ? <RowAction action={disableCollector} id={c.id} label="Uitzetten" busyLabel="Bezig…" className="text-xs text-ac hover:underline" />
                  : <RowAction action={enableCollector} id={c.id} label="Aanzetten" busyLabel="Bezig…" className="text-xs text-ac hover:underline" />}
                <RowAction action={removeCollector} id={c.id} label="Verwijderen" busyLabel="Bezig…" className="text-xs text-da hover:underline" confirm="Deze collector verwijderen? Zijn subnetten en scanlogboek verdwijnen ook. Gevonden apparaten blijven staan." />
              </div>}
            </div>
            <div className="min-w-0 space-y-3">
              <p>Toegestaan op de computer: {c.local_subnets?.length ? <span className="mono">{c.local_subnets.join(", ")}</span> : <span className="text-mu">{c.local_subnets ? "niets" : "nog niet gemeld"}</span>}
                <br />SNMP-aanmelding voor: {c.snmp_subnets?.length ? <span className="mono">{c.snmp_subnets.join(", ")}</span> : <span className="text-mu">geen subnet</span>}
                <br />Meet {measured === 1 ? "1 apparaat" : `${measured} apparaten`}{measured > 0 ? " elke minuut" : ""}{measured > 500 ? "; hoogstens 500 tegelijk, gebruik een tweede collector" : ""}.</p>
              {admin && measured > 0 && !agentAtLeast(version, "1.2.0") && <p className="text-wa">Voor blijvend meten is agent 1.2.0 nodig; hier draait {version ?? "een onbekende versie"}.</p>}
              {admin && own.length === 0 && <p className="text-mu">Voeg eerst een subnet toe; daarna staat hier de opdracht voor de computer.</p>}
              {admin && own.length > 0 && <details open={missing}><summary className="cursor-pointer font-medium">Instellen op de computer</summary>
                <p className="mt-2">Open daar PowerShell als administrator en geef toestemming voor deze subnetten. De lijst vervangt de vorige.</p>
                <Command label="Opdracht om te scannen toe te staan">{`${EXE} collector enable --subnet ${own.join(",")}`}</Command>
                <p className="mt-2">Voor gegevens uit switches, routers en printers: bewaar daar ook een SNMPv3-aanmelding. De opdracht vraagt om de wachtwoorden; die blijven op de computer.</p>
                <Command label="Opdracht om een SNMP-aanmelding te bewaren">{`${EXE} snmp add --subnet ${own[0]} --user GEBRUIKER`}</Command>
              </details>}
            </div>
          </div>;
        })}
        {!collectors.length && <p className="p-4 text-sm text-mu">Er is nog geen collector.</p>}
      </div>
      {admin && (agents.length > 0 ? <ActionForm action={addCollector} className="flex flex-wrap items-end gap-3 border-t border-ln p-4 text-sm">
        <div className="min-w-0"><label htmlFor="collector-device">Computer met de agent</label>
          <select id="collector-device" name="component_id" required defaultValue="" className="input mt-1">
            <option value="" disabled>Kies een computer</option>
            {agents.map((agent) => <option key={agent.component_id} value={agent.component_id}>{agent.component_name} (agent {agent.agent_version ?? "onbekend"})</option>)}
          </select></div>
        <ActionButton className={collectors.length ? "btn" : "btn-primary"}>Aanwijzen als collector</ActionButton>
        <p className="w-full text-xs text-mu">Agent 1.1.0 of nieuwer is nodig; voor blijvend meten 1.2.0.</p>
      </ActionForm> : !collectors.length && <p className="border-t border-ln p-4 text-sm">Sluit eerst een computer aan met de Windows-agent. <Link href="/infrastructure/discovery" className={link}>Apparaat aansluiten</Link></p>)}
    </section>

    <section className="panel" aria-labelledby="logboek">
      <div className="panel-head"><h2 id="logboek" className="text-sm font-semibold">Scanlogboek</h2><span className="text-xs text-mu">Laatste 20 scans; na 90 dagen verwijderd</span></div>
      <div className="overflow-x-auto"><table className="data-table min-w-[640px]">
        <thead><tr><th scope="col">Begonnen</th><th scope="col">Subnet</th><th scope="col">Aanleiding</th><th scope="col">Resultaat</th><th scope="col">Onderzocht</th><th scope="col">Gevonden</th><th scope="col">Nieuw</th></tr></thead>
        <tbody>
          {scans.map((scan) => <tr key={scan.id}>
            <td><When iso={scan.started_at} /></td>
            <td>{scan.scope_name}<span className="sub mono">{scan.cidr}</span></td>
            <td>{scan.trigger === "manual" ? "Aangevraagd" : "Rooster"}</td>
            <td><Status severity={SCAN_STATUS[scan.status]?.severity ?? "unknown"} label={SCAN_STATUS[scan.status]?.label ?? scan.status} />{scan.error && <span className="sub">{scan.error}</span>}</td>
            <td>{scan.hosts_probed} van {scan.hosts_total}</td><td>{scan.responders}</td><td>{scan.new_candidates}</td>
          </tr>)}
          {!scans.length && <tr><td colSpan={7} className="text-mu">Er is nog niet gescand.</td></tr>}
        </tbody>
      </table></div>
    </section>
  </div>;
}
