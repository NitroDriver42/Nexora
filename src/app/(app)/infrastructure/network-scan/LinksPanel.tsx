import { Fragment } from "react";
import Link from "next/link";
import ActionForm, { ActionButton, RowAction } from "@/components/ActionForm";
import Status from "@/components/Status";
import { LINK_FILTERS, MATCH_TEXT, PORT_STATUS, type LinkFilter } from "@/lib/discovery";
import { deviceHref } from "@/lib/routes";
import { confirmLink, ignoreLink, restoreLink } from "./actions";

export type FoundLink = {
  id: string; component_id: string; component_name: string; local_port: string; protocol: string; remote_name: string | null; remote_mac: string | null;
  remote_port: string | null; remote_id: string | null; remote_component_name: string | null; match_kind: string | null; existing: boolean; port_status: string | null; last_seen_at: string;
};
type Props = {
  links: FoundLink[]; counts: Record<LinkFilter, number>; filter: LinkFilter; editor: boolean; selected: string | null; devices: { id: string; name: string }[];
  href: (next: { verbindingen?: LinkFilter; verbinding?: string }) => string; when: (iso: string) => React.ReactNode;
};

/** Verbindingen die switches en routers zelf melden (LLDP en CDP). Pas na bevestigen staan ze in de topologie. */
export default function LinksPanel({ links, counts, filter, editor, selected, devices, href, when }: Props) {
  return <section className="panel" aria-labelledby="verbindingen">
    <div className="panel-head flex-wrap"><h2 id="verbindingen" className="text-sm font-semibold">Gevonden verbindingen</h2>
      <nav className="segmented max-w-full overflow-x-auto" aria-label="Toon gevonden verbindingen">{LINK_FILTERS.map(([key, label]) =>
        <Link key={key} href={href({ verbindingen: key })} scroll={false} aria-current={key === filter ? "true" : undefined} className="whitespace-nowrap">{label} ({counts[key]})</Link>)}</nav></div>
    <p className="px-4 py-3 text-sm text-mu">Netwerkapparaten melden zelf wat er op hun poorten zit. Na bevestigen staat de verbinding in de <Link href="/topology" className="text-ac underline">topologie</Link> en volgt ze de stand van de poort.</p>
    <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
      <thead><tr><th scope="col">Apparaat</th><th scope="col">Poort</th><th scope="col">Verbonden met</th><th scope="col">Poort daar</th><th scope="col">Laatst gemeld</th>{editor && <th scope="col"><span className="sr-only">Acties</span></th>}</tr></thead>
      <tbody>
        {links.map((item) => <Fragment key={item.id}><tr>
          <th scope="row" className="font-medium"><Link href={deviceHref(item.component_id)}>{item.component_name}</Link></th>
          <td>{item.local_port}{item.port_status && <span className="sub"><Status severity={PORT_STATUS[item.port_status]?.severity ?? "unknown"} label={PORT_STATUS[item.port_status]?.label ?? item.port_status} /></span>}</td>
          <td>{item.remote_id ? <><Link href={deviceHref(item.remote_id)}>{item.remote_component_name}</Link>{filter !== "accepted" && <span className="sub">{item.match_kind ? MATCH_TEXT[item.match_kind] : ""}{item.existing ? ", staat al in de topologie" : ""}</span>}</>
            : <>{item.remote_name ?? <span className="mono">{item.remote_mac}</span>}<span className="sub">Niet herkend{item.remote_name && item.remote_mac ? ` (${item.remote_mac})` : ""}</span></>}</td>
          <td>{item.remote_port ?? <span className="text-mu">Onbekend</span>}</td>
          <td>{when(item.last_seen_at)}<span className="sub">via {item.protocol.toUpperCase()}</span></td>
          {editor && <td><div className="flex flex-wrap items-start gap-3">
            {filter === "new" && item.remote_id && <ActionForm action={confirmLink}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="component_id" value={item.remote_id} />
              <ActionButton className="text-xs text-ac hover:underline">Bevestigen<span className="sr-only"> {item.component_name} {item.local_port}</span></ActionButton></ActionForm>}
            {filter === "new" && <Link href={selected === item.id ? href({}) : href({ verbinding: item.id })} scroll={false} className="text-xs">{selected === item.id ? "Sluiten" : item.remote_id ? "Ander apparaat" : "Apparaat kiezen"}<span className="sr-only"> voor {item.component_name} {item.local_port}</span></Link>}
            {filter === "new" ? <RowAction action={ignoreLink} id={item.id} label="Negeren" busyLabel="Bezig…" className="text-xs text-mu hover:underline" />
              : <RowAction action={restoreLink} id={item.id} label={filter === "accepted" ? "Niet meer volgen" : "Niet meer negeren"} busyLabel="Bezig…" className="text-xs text-ac hover:underline"
                confirm={filter === "accepted" ? "De poort niet meer volgen? De verbinding blijft in de topologie staan." : undefined} />}
          </div></td>}
        </tr>
        {editor && filter === "new" && selected === item.id && <tr><td colSpan={6}>
          <ActionForm action={confirmLink} className="flex flex-wrap items-end gap-3 py-2 text-sm">
            <input type="hidden" name="id" value={item.id} />
            <div className="min-w-0"><label htmlFor="link-remote">Apparaat op {item.local_port}</label>
              <select id="link-remote" name="component_id" required defaultValue="" className="input mt-1"><option value="" disabled>Kies een apparaat</option>
                {devices.filter((device) => device.id !== item.component_id).map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}</select></div>
            <ActionButton className="btn-primary">Bevestigen</ActionButton>
            <p className="w-full text-xs text-mu">Staat het er niet bij? Voeg het dan eerst toe aan de inventaris.</p>
          </ActionForm></td></tr>}
        </Fragment>)}
        {!links.length && <tr><td colSpan={editor ? 6 : 5} className="text-mu">{filter === "new" ? "Geen voorstellen. Verbindingen verschijnen als een switch of router via SNMP wordt uitgelezen en daar LLDP of CDP aanstaat." : "Geen verbindingen in deze lijst."}</td></tr>}
      </tbody>
    </table></div>
  </section>;
}
