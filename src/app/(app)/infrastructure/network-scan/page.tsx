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
import { getT } from "@/lib/i18n/server";
import { m } from "@/lib/i18n";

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

async function When({ iso }: { iso: string }) {
  const t = await getT();
  return <time dateTime={iso} title={t.dateTime(iso, { timeZone: "Europe/Amsterdam" })}>{relativeTime(iso, t)}</time>;
}

function Command({ label, children }: { label: string; children: string }) {
  return <pre className="mono mt-1 overflow-x-auto rounded-[var(--r-sm)] border border-ln bg-sf2 p-2 text-xs" tabIndex={0} aria-label={label}>{children}</pre>;
}

async function ScopeFields({ scope, prefix }: { scope?: Scope; prefix: string }) {
  const t = await getT();
  return <>
    <div><label htmlFor={`${prefix}-name`}>{t("Naam")}</label>
      <input id={`${prefix}-name`} name="name" required maxLength={80} defaultValue={scope?.name} placeholder={t("Bijvoorbeeld: kantoor Utrecht")} className="input mt-1" /></div>
    <div><label htmlFor={`${prefix}-interval`}>{t("Hoe vaak")}</label>
      <select id={`${prefix}-interval`} name="interval" defaultValue={scope?.interval_minutes ?? 1440} className="input mt-1">
        {INTERVALS.map(([minutes, label]) => <option key={minutes} value={minutes}>{t(label)}</option>)}
      </select></div>
    <div><label htmlFor={`${prefix}-rate`}>{t("Adressen per seconde")}</label>
      <input id={`${prefix}-rate`} name="rate" type="number" min={1} max={100} required defaultValue={scope?.rate_per_second ?? 20} className="input mt-1" /></div>
    <fieldset><legend>{t("Alleen tussen (optioneel)")}</legend>
      <div className="mt-1 flex items-center gap-2">
        <input name="window_start" type="time" aria-label={t("Vanaf")} defaultValue={hhmm(scope?.window_start ?? null)} className="input" />
        <span>{t("en")}</span>
        <input name="window_end" type="time" aria-label={t("Tot")} defaultValue={hhmm(scope?.window_end ?? null)} className="input" />
      </div></fieldset>
    <label className="flex items-center gap-2"><input type="checkbox" name="use_snmp" defaultChecked={scope?.use_snmp ?? true} />{t("Ook uitlezen via SNMP")}</label>
  </>;
}

export default async function NetworkScanPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  if (environment !== "production") return <section className="panel"><div className="panel-body text-sm">
    <h2 className="text-sm font-semibold">{t("Netwerkdetectie werkt alleen in Productie")}</h2>
    <p className="mt-2 text-mu">{t("Een collector zoekt apparaten in een echt netwerk. In de demo-omgeving wordt niets gescand en staan hier geen voorbeelden. Schakel bovenaan naar Productie om een collector in te stellen.")}</p>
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
    throw new Error(t("Netwerkdetectie kon niet worden geladen."));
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
  const collectorName = (id: string) => collectors.find((c) => c.id === id)?.components?.name ?? t("Onbekend");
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

  const collectorStatus = (c: Collector) => !c.enabled ? <Status severity="unknown" label={t("Uitgezet")} />
    : !c.last_contact_at ? <Status severity="unknown" label={t("Wacht op de computer")} />
    : contactLost(c.last_contact_at) ? <Status severity="warning" label={t("Geen contact")} />
    : <Status severity="ok" label={t("Actief")} />;

  const scopeState = (s: Scope) => {
    const collector = collectors.find((c) => c.id === s.collector_id);
    const last = scans.find((scan) => scan.scope_id === s.id);
    if (!s.enabled) return <Status severity="unknown" label={t("Uitgezet")} />;
    if (collector && allowedLocally(s.cidr, collector.local_subnets) === false) return <><Status severity="warning" label={t("Niet toegestaan op de computer")} /><span className="sub">{t("Voer daar de opdracht bij Collectors uit.")}</span></>;
    if (last?.status === "running") return <Status severity="info" label={t("Bezig: {done} van {total}", { done: last.hosts_probed, total: last.hosts_total })} />;
    if (s.scan_requested_at && (!last || s.scan_requested_at > last.started_at)) return <><Status severity="info" label={t("Aangevraagd")} />{s.window_start && <span className="sub">{t("Begint binnen het tijdvenster.")}</span>}</>;
    return last ? <>{t("Laatst")} <When iso={last.started_at} /></> : <span className="text-mu">{t("Nog niet gescand")}</span>;
  };

  return <div className="space-y-4">
    {selectedId && <section className="panel" aria-labelledby="beoordelen">
      <div className="panel-head"><h2 id="beoordelen" className="text-sm font-semibold">{selected ? t("Gevonden op {ip}", { ip: selected.ip }) : t("Gevonden apparaat")}</h2><Link href={href({ pagina: pageNumber })}>{t("Sluiten")}</Link></div>
      {!selected ? <p className="panel-body text-sm text-mu">{t("Dit gevonden apparaat bestaat niet meer.")}</p> : <div className="panel-body grid grid-cols-1 gap-6 text-sm lg:grid-cols-2">
        <dl className="grid grid-cols-[8rem_minmax(0,1fr)] content-start gap-x-3 gap-y-1.5">
          {([[m("Naam"), selected.sys_name ?? selected.hostname], [m("MAC-adres"), selected.mac_address], [m("Fabrikant"), selected.vendor], [m("Model"), selected.model], [m("Serienummer"), selected.serial],
            [m("Omschrijving"), selected.sys_descr], [m("Gevonden via"), selected.methods.map((method) => METHODS[method] ?? method).join(", ")], [m("Subnet"), selected.scope_name], [m("Collector"), selected.collector_name]] as const)
            .map(([label, text]) => <div key={label} className="contents"><dt className="text-mu">{t(label)}</dt><dd className="break-words">{text || <span className="text-mu">{t("Niet bekend")}</span>}</dd></div>)}
          <dt className="text-mu">{t("Eerst gezien")}</dt><dd><When iso={selected.first_seen_at} /></dd>
          <dt className="text-mu">{t("Laatst gezien")}</dt><dd><When iso={selected.last_seen_at} /></dd>
        </dl>
        {selected.bucket === "toegevoegd" && selected.component_id ? <div className="space-y-3">
          <p>{t("Hoort bij")} <Link href={deviceHref(selected.component_id)} className={link}>{selected.component_name}</Link> {t("in de inventaris.")}</p>
          <p className="text-mu">{monitored.some((item) => item.component_id === selected.component_id) ? t("De collector meet dit apparaat elke minuut. Uitzetten kan op de pagina van het apparaat.")
            : t("De collector meet dit apparaat niet: het heeft een eigen agent, meten is uitgezet, of de collector of het subnet staat uit.")}</p>
          {editor && <RowAction action={restoreCandidate} id={selected.id} label={t("Koppeling verbreken")} busyLabel={t("Bezig…")} confirm={t("De koppeling verbreken? Het apparaat zelf blijft in de inventaris.")} />}
        </div> : !editor ? <p className="text-mu">{t("Alleen beheerders en engineers voegen gevonden apparaten toe.")}</p> : <div className="space-y-4">
          {selected.component_id && <p>{t("Dit lijkt op")} <Link href={deviceHref(selected.component_id)} className={link}>{selected.component_name}</Link>: {MATCH_TEXT[selected.match_kind ?? ""] ? t(MATCH_TEXT[selected.match_kind ?? ""]) : t("overeenkomst")}. {t("Klopt dat, koppel het dan.")}</p>}
          <ActionForm action={linkCandidate} className="form-group space-y-3">
            <h3 className="font-semibold">{t("Koppelen aan een bestaand apparaat")}</h3>
            <input type="hidden" name="id" value={selected.id} />
            <div><label htmlFor="link-component">{t("Apparaat")}</label>
              <select id="link-component" name="component_id" required defaultValue={selected.component_id ?? ""} className="input mt-1">
                <option value="" disabled>{t("Kies een apparaat")}</option>
                {(devicesResult?.data ?? []).map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}
              </select></div>
            <p className="text-xs text-mu">{t("Alleen lege velden worden aangevuld.")}</p>
            <ActionButton className={selected.component_id ? "btn-primary" : "btn"}>{t("Koppelen")}</ActionButton>
          </ActionForm>
          <ActionForm action={acceptCandidate} className="form-group space-y-3">
            <h3 className="font-semibold">{t("Toevoegen als nieuw apparaat")}</h3>
            <input type="hidden" name="id" value={selected.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="accept-name">{t("Naam")}</label><input id="accept-name" name="name" required maxLength={120} defaultValue={suggestName(selected)} className="input mt-1" /></div>
              <div><label htmlFor="accept-category">{t("Soort")}</label>
                <select id="accept-category" name="category" required defaultValue={selected.category ?? ""} className="input mt-1">
                  <option value="" disabled>{t("Kies een soort")}</option>
                  {HARDWARE_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
                </select></div>
            </div>
            <ActionButton className={selected.component_id ? "btn" : "btn-primary"}>{t("Toevoegen")}</ActionButton>
          </ActionForm>
          {selected.bucket === "genegeerd" ? <RowAction action={restoreCandidate} id={selected.id} label={t("Niet meer negeren")} busyLabel={t("Bezig…")} />
            : <RowAction action={ignoreCandidate} id={selected.id} label={t("Negeren")} busyLabel={t("Bezig…")} />}
        </div>}
      </div>}
    </section>}

    <section className="panel" aria-labelledby="gevonden">
      <div className="panel-head flex-wrap"><h2 id="gevonden" className="text-sm font-semibold">{t("Gevonden apparaten")}</h2>
        <nav className="segmented max-w-full overflow-x-auto" aria-label={t("Toon gevonden apparaten")}>{CANDIDATE_FILTERS.map(([key, label]) =>
          <Link key={key} href={href({ toon: key })} aria-current={key === filter ? "true" : undefined} className="whitespace-nowrap">{t("{label} ({n})", { label: t(label), n: counts.get(key) ?? 0 })}</Link>)}</nav></div>
      <p className="px-4 py-3 text-sm text-mu">{t("Deze lijst staat los van de inventaris: niets hiervan telt mee tot iemand het toevoegt of koppelt. Daarna meet de collector het apparaat elke minuut.")}</p>
      <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
        <thead><tr><th scope="col">{t("Adres")}</th><th scope="col">{t("Naam")}</th><th scope="col">{t("Fabrikant en model")}</th><th scope="col">{t("Gevonden via")}</th><th scope="col">{t("Laatst gezien")}</th><th scope="col">{filter === "nieuw" || filter === "genegeerd" ? t("Subnet") : filter === "bekend" ? t("Lijkt op") : t("Apparaat")}</th><th scope="col"><span className="sr-only">{t("Acties")}</span></th></tr></thead>
        <tbody>
          {candidates.map((c) => <tr key={c.id}>
            <th scope="row" className="mono font-medium">{c.ip}{c.mac_address && <span className="sub">{c.mac_address}</span>}</th>
            <td>{c.sys_name ?? c.hostname ?? <span className="text-mu">{t("Onbekend")}</span>}</td>
            <td>{c.vendor || c.model ? <>{c.vendor}{c.model && <span className="sub">{c.model}</span>}</> : <span className="text-mu">{t("Onbekend")}</span>}</td>
            <td>{c.methods.map((method) => METHODS[method] ?? method).join(", ")}</td>
            <td><When iso={c.last_seen_at} /></td>
            <td>{c.component_id ? <><Link href={deviceHref(c.component_id)}>{c.component_name}</Link>{c.match_kind && MATCH_TEXT[c.match_kind] && <span className="sub">{t(MATCH_TEXT[c.match_kind])}</span>}</> : c.scope_name ?? <span className="text-mu">{t("Verwijderd")}</span>}</td>
            <td><Link href={href({ pagina: pageNumber, beoordeel: c.id })}>{editor && c.bucket !== "toegevoegd" ? t("Beoordelen") : t("Bekijken")}<span className="sr-only"> {c.ip}</span></Link></td>
          </tr>)}
          {!candidates.length && <tr><td colSpan={7} className="text-mu">{counts.size ? t("Geen apparaten in deze lijst.") : collectors.length ? t("Er zijn nog geen apparaten gevonden.") : <>{t("Er is nog niets gezocht. Begin met")} <a href="#collectors" className={link}>{t("een collector")}</a>.</>}</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && <nav className="flex items-center gap-4 border-t border-ln px-4 py-2 text-sm" aria-label={t("Pagina's")}>
        {pageNumber > 1 && <Link href={href({ pagina: pageNumber - 1 })} className={link}>{t("Vorige")}</Link>}
        <span className="text-mu">{t("Pagina {page} van {pages}", { page: pageNumber, pages })}</span>
        {pageNumber < pages && <Link href={href({ pagina: pageNumber + 1 })} className={link}>{t("Volgende")}</Link>}
      </nav>}
    </section>

    <LinksPanel links={links[LINK_FILTERS.findIndex(([key]) => key === linkFilter)]} counts={linkCounts} filter={linkFilter} editor={editor} selected={linkId} devices={devicesResult?.data ?? []}
      href={(next) => href({ pagina: pageNumber, ...next })} when={(iso) => <When iso={iso} />} t={t} />

    <section className="panel" aria-labelledby="subnetten">
      <div className="panel-head"><h2 id="subnetten" className="text-sm font-semibold">{t("Subnetten")}</h2></div>
      <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
        <thead><tr><th scope="col">{t("Subnet")}</th><th scope="col">{t("Collector")}</th><th scope="col">{t("Rooster")}</th><th scope="col">{t("Tempo")}</th><th scope="col">{t("Stand")}</th>{admin && <th scope="col"><span className="sr-only">{t("Acties")}</span></th>}</tr></thead>
        <tbody>
          {scopes.map((s) => <Fragment key={s.id}><tr>
            <th scope="row" className="font-medium">{s.name}<span className="sub mono">{s.cidr}</span></th>
            <td>{collectorName(s.collector_id)}</td>
            <td>{intervalText(s.interval_minutes, t)}{s.window_start && <span className="sub">{t("tussen {from} en {to}", { from: hhmm(s.window_start), to: hhmm(s.window_end) })}</span>}</td>
            <td>{t("{n} per seconde", { n: s.rate_per_second })}<span className="sub">{s.use_snmp ? t("{n} adressen, met SNMP", { n: hostCount(s.cidr) }) : t("{n} adressen, zonder SNMP", { n: hostCount(s.cidr) })}</span></td>
            <td>{scopeState(s)}</td>
            {admin && <td><div className="flex flex-wrap items-start gap-3">
              {s.enabled && <RowAction action={requestScan} id={s.id} label={t("Nu scannen")} busyLabel={t("Bezig…")} className="text-xs text-ac hover:underline" />}
              <Link href={editingId === s.id ? href({}) : href({ wijzig: s.id })} scroll={false} className="text-xs">{editingId === s.id ? t("Sluiten") : t("Wijzigen")}<span className="sr-only"> {s.name}</span></Link>
              <RowAction action={removeScope} id={s.id} label={t("Verwijderen")} busyLabel={t("Bezig…")} className="text-xs text-da hover:underline" confirm={t("{name} ({cidr}) niet meer scannen? Gevonden apparaten blijven staan.", { name: s.name, cidr: s.cidr })} />
            </div></td>}
          </tr>
          {admin && editingId === s.id && <tr><td colSpan={6}>
            <ActionForm action={updateScope} className="grid gap-4 py-2 text-sm sm:grid-cols-2 lg:grid-cols-3" aria-label={t("{name} wijzigen", { name: s.name })}>
              <input type="hidden" name="id" value={s.id} />
              <ScopeFields scope={s} prefix={`s-${s.id}`} />
              <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={s.enabled} />{t("Scannen staat aan")}</label>
              <div className="sm:col-span-2 lg:col-span-3"><ActionButton className="btn-primary">{t("Opslaan")}</ActionButton></div>
            </ActionForm></td></tr>}
          </Fragment>)}
          {!scopes.length && <tr><td colSpan={admin ? 6 : 5} className="text-mu">{collectors.length ? t("Er wordt nog niets gescand. Voeg een subnet toe.") : t("Er wordt niets gescand.")}</td></tr>}
        </tbody>
      </table></div>
      {admin && collectors.length > 0 && <details className="border-t border-ln"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{t("Subnet toevoegen")}</summary>
        <ActionForm action={addScope} className="grid gap-4 px-4 pb-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><label htmlFor="scope-collector">{t("Collector")}</label>
            <select id="scope-collector" name="collector_id" className="input mt-1">{collectors.map((c) => <option key={c.id} value={c.id}>{c.components?.name}</option>)}</select></div>
          <div><label htmlFor="scope-cidr">{t("Subnet")}</label><input id="scope-cidr" name="cidr" required maxLength={18} placeholder="192.168.1.0/24" className="input mono mt-1" /></div>
          <ScopeFields prefix="scope" />
          <div className="sm:col-span-2 lg:col-span-3">
            <p className="mb-3 text-xs text-mu">{t("Alleen privéadressen, hoogstens 4096 per subnet. Scan alleen netwerken waarvoor je toestemming hebt.")}</p>
            <ActionButton className="btn-primary">{t("Subnet toevoegen")}</ActionButton>
          </div>
        </ActionForm></details>}
    </section>

    <section className="panel" aria-labelledby="collectors">
      <div className="panel-head"><h2 id="collectors" className="text-sm font-semibold">{t("Collectors")}</h2></div>
      <p className="px-4 py-3 text-sm text-mu">{t("Een collector is een computer met de NEXORA Agent die het netwerk om zich heen onderzoekt. Hij scant alleen subnetten die hier staan én die op de computer zelf zijn toegestaan.")}</p>
      <div className="divide-y divide-ln border-t border-ln">
        {collectors.map((c) => {
          const own = scopes.filter((s) => s.collector_id === c.id).map((s) => s.cidr);
          const measured = monitored.filter((item) => item.collector_id === c.id).length;
          const version = agentsResult?.data?.find((agent) => agent.component_id === c.component_id)?.agent_version;
          const missing = own.some((cidr) => allowedLocally(cidr, c.local_subnets) !== true);
          return <div key={c.id} className="grid grid-cols-1 gap-3 p-4 text-sm lg:grid-cols-[16rem_minmax(0,1fr)]">
            <div className="space-y-1">
              <Link href={deviceHref(c.component_id)} className="font-semibold text-ac hover:underline">{c.components?.name ?? t("Onbekend")}</Link>
              <div>{collectorStatus(c)}</div>
              {c.last_contact_at && <p className="text-xs text-mu">{t("Laatste contact")} <When iso={c.last_contact_at} /></p>}
              {admin && <div className="flex gap-3 pt-1">
                {c.enabled ? <RowAction action={disableCollector} id={c.id} label={t("Uitzetten")} busyLabel={t("Bezig…")} className="text-xs text-ac hover:underline" />
                  : <RowAction action={enableCollector} id={c.id} label={t("Aanzetten")} busyLabel={t("Bezig…")} className="text-xs text-ac hover:underline" />}
                <RowAction action={removeCollector} id={c.id} label={t("Verwijderen")} busyLabel={t("Bezig…")} className="text-xs text-da hover:underline" confirm={t("Deze collector verwijderen? Zijn subnetten en scanlogboek verdwijnen ook. Gevonden apparaten blijven staan.")} />
              </div>}
            </div>
            <div className="min-w-0 space-y-3">
              <p>{t("Toegestaan op de computer:")} {c.local_subnets?.length ? <span className="mono">{c.local_subnets.join(", ")}</span> : <span className="text-mu">{c.local_subnets ? t("niets") : t("nog niet gemeld")}</span>}
                <br />{t("SNMP-aanmelding voor:")} {c.snmp_subnets?.length ? <span className="mono">{c.snmp_subnets.join(", ")}</span> : <span className="text-mu">{t("geen subnet")}</span>}
                <br />{measured === 1 ? t("Meet 1 apparaat") : t("Meet {n} apparaten", { n: measured })}{measured > 0 ? t(" elke minuut") : ""}{measured > 500 ? t("; hoogstens 500 tegelijk, gebruik een tweede collector") : ""}.</p>
              {admin && measured > 0 && !agentAtLeast(version, "1.2.0") && <p className="text-wa">{t("Voor blijvend meten is agent 1.2.0 nodig; hier draait {version}.", { version: version ?? t("een onbekende versie") })}</p>}
              {admin && own.length === 0 && <p className="text-mu">{t("Voeg eerst een subnet toe; daarna staat hier de opdracht voor de computer.")}</p>}
              {admin && own.length > 0 && <details open={missing}><summary className="cursor-pointer font-medium">{t("Instellen op de computer")}</summary>
                <p className="mt-2">{t("Open daar PowerShell als administrator en geef toestemming voor deze subnetten. De lijst vervangt de vorige.")}</p>
                <Command label={t("Opdracht om te scannen toe te staan")}>{`${EXE} collector enable --subnet ${own.join(",")}`}</Command>
                <p className="mt-2">{t("Voor gegevens uit switches, routers en printers: bewaar daar ook een SNMPv3-aanmelding. De opdracht vraagt om de wachtwoorden; die blijven op de computer.")}</p>
                <Command label={t("Opdracht om een SNMP-aanmelding te bewaren")}>{`${EXE} snmp add --subnet ${own[0]} --user GEBRUIKER`}</Command>
              </details>}
            </div>
          </div>;
        })}
        {!collectors.length && <p className="p-4 text-sm text-mu">{t("Er is nog geen collector.")}</p>}
      </div>
      {admin && (agents.length > 0 ? <ActionForm action={addCollector} className="flex flex-wrap items-end gap-3 border-t border-ln p-4 text-sm">
        <div className="min-w-0"><label htmlFor="collector-device">{t("Computer met de agent")}</label>
          <select id="collector-device" name="component_id" required defaultValue="" className="input mt-1">
            <option value="" disabled>{t("Kies een computer")}</option>
            {agents.map((agent) => <option key={agent.component_id} value={agent.component_id}>{t("{name} (agent {version})", { name: agent.component_name, version: agent.agent_version ?? t("onbekend") })}</option>)}
          </select></div>
        <ActionButton className={collectors.length ? "btn" : "btn-primary"}>{t("Aanwijzen als collector")}</ActionButton>
        <p className="w-full text-xs text-mu">{t("Agent 1.1.0 of nieuwer is nodig; voor blijvend meten 1.2.0.")}</p>
      </ActionForm> : !collectors.length && <p className="border-t border-ln p-4 text-sm">{t("Sluit eerst een computer aan met de Windows-agent.")} <Link href="/infrastructure/discovery" className={link}>{t("Apparaat aansluiten")}</Link></p>)}
    </section>

    <section className="panel" aria-labelledby="logboek">
      <div className="panel-head"><h2 id="logboek" className="text-sm font-semibold">{t("Scanlogboek")}</h2><span className="text-xs text-mu">{t("Laatste 20 scans; na 90 dagen verwijderd")}</span></div>
      <div className="overflow-x-auto"><table className="data-table min-w-[640px]">
        <thead><tr><th scope="col">{t("Begonnen")}</th><th scope="col">{t("Subnet")}</th><th scope="col">{t("Aanleiding")}</th><th scope="col">{t("Resultaat")}</th><th scope="col">{t("Onderzocht")}</th><th scope="col">{t("Gevonden")}</th><th scope="col">{t("Nieuw")}</th></tr></thead>
        <tbody>
          {scans.map((scan) => <tr key={scan.id}>
            <td><When iso={scan.started_at} /></td>
            <td>{scan.scope_name}<span className="sub mono">{scan.cidr}</span></td>
            <td>{scan.trigger === "manual" ? t("Aangevraagd") : t("Rooster")}</td>
            <td><Status severity={SCAN_STATUS[scan.status]?.severity ?? "unknown"} label={SCAN_STATUS[scan.status] ? t(SCAN_STATUS[scan.status].label) : scan.status} />{scan.error && <span className="sub">{scan.error}</span>}</td>
            <td>{t("{done} van {total}", { done: scan.hosts_probed, total: scan.hosts_total })}</td><td>{scan.responders}</td><td>{scan.new_candidates}</td>
          </tr>)}
          {!scans.length && <tr><td colSpan={7} className="text-mu">{t("Er is nog niet gescand.")}</td></tr>}
        </tbody>
      </table></div>
    </section>
  </div>;
}
