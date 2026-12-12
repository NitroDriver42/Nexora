import { Fragment } from "react";
import Link from "next/link";
import ActionForm, { ActionButton, RowAction } from "@/components/ActionForm";
import Status from "@/components/Status";
import { LINK_FILTERS, MATCH_TEXT, PORT_STATUS, type LinkFilter } from "@/lib/discovery";
import { deviceHref } from "@/lib/routes";
import { confirmLink, ignoreLink, restoreLink } from "./actions";
import type { T } from "@/lib/i18n";

export type FoundLink = {
  id: string; component_id: string; component_name: string; local_port: string; protocol: string; remote_name: string | null; remote_mac: string | null;
  remote_port: string | null; remote_id: string | null; remote_component_name: string | null; match_kind: string | null; existing: boolean; port_status: string | null; last_seen_at: string;
};
type Props = {
  links: FoundLink[]; counts: Record<LinkFilter, number>; filter: LinkFilter; editor: boolean; selected: string | null; devices: { id: string; name: string }[];
  href: (next: { verbindingen?: LinkFilter; verbinding?: string }) => string; when: (iso: string) => React.ReactNode; t: T;
};

/** Verbindingen die switches en routers zelf melden (LLDP en CDP). Pas na bevestigen staan ze in de topologie. */
export default function LinksPanel({ links, counts, filter, editor, selected, devices, href, when, t }: Props) {
  return <section className="panel" aria-labelledby="verbindingen">
    <div className="panel-head flex-wrap"><h2 id="verbindingen" className="text-sm font-semibold">{t("Gevonden verbindingen")}</h2>
      <nav className="segmented max-w-full overflow-x-auto" aria-label={t("Toon gevonden verbindingen")}>{LINK_FILTERS.map(([key, label]) =>
        <Link key={key} href={href({ verbindingen: key })} scroll={false} aria-current={key === filter ? "true" : undefined} className="whitespace-nowrap">{t("{label} ({n})", { label: t(label), n: counts[key] })}</Link>)}</nav></div>
    <p className="px-4 py-3 text-sm text-mu">{t("Netwerkapparaten melden zelf wat er op hun poorten zit. Na bevestigen staat de verbinding in de")} <Link href="/topology" className="text-ac underline">{t("topologie")}</Link> {t("en volgt ze de stand van de poort.")}</p>
    <div className="overflow-x-auto"><table className="data-table min-w-[760px]">
      <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Poort")}</th><th scope="col">{t("Verbonden met")}</th><th scope="col">{t("Poort daar")}</th><th scope="col">{t("Laatst gemeld")}</th>{editor && <th scope="col"><span className="sr-only">{t("Acties")}</span></th>}</tr></thead>
      <tbody>
        {links.map((item) => <Fragment key={item.id}><tr>
          <th scope="row" className="font-medium"><Link href={deviceHref(item.component_id)}>{item.component_name}</Link></th>
          <td>{item.local_port}{item.port_status && <span className="sub"><Status severity={PORT_STATUS[item.port_status]?.severity ?? "unknown"} label={PORT_STATUS[item.port_status] ? t(PORT_STATUS[item.port_status].label) : item.port_status} /></span>}</td>
          <td>{item.remote_id ? <><Link href={deviceHref(item.remote_id)}>{item.remote_component_name}</Link>{filter !== "accepted" && <span className="sub">{item.match_kind && MATCH_TEXT[item.match_kind] ? t(MATCH_TEXT[item.match_kind]) : ""}{item.existing ? t(", staat al in de topologie") : ""}</span>}</>
            : <>{item.remote_name ?? <span className="mono">{item.remote_mac}</span>}<span className="sub">{t("Niet herkend")}{item.remote_name && item.remote_mac ? ` (${item.remote_mac})` : ""}</span></>}</td>
          <td>{item.remote_port ?? <span className="text-mu">{t("Onbekend")}</span>}</td>
          <td>{when(item.last_seen_at)}<span className="sub">{t("via {protocol}", { protocol: item.protocol.toUpperCase() })}</span></td>
          {editor && <td><div className="flex flex-wrap items-start gap-3">
            {filter === "new" && item.remote_id && <ActionForm action={confirmLink}><input type="hidden" name="id" value={item.id} /><input type="hidden" name="component_id" value={item.remote_id} />
              <ActionButton className="text-xs text-ac hover:underline">{t("Bevestigen")}<span className="sr-only"> {item.component_name} {item.local_port}</span></ActionButton></ActionForm>}
            {filter === "new" && <Link href={selected === item.id ? href({}) : href({ verbinding: item.id })} scroll={false} className="text-xs">{selected === item.id ? t("Sluiten") : item.remote_id ? t("Ander apparaat") : t("Apparaat kiezen")}<span className="sr-only"> {t("voor")} {item.component_name} {item.local_port}</span></Link>}
            {filter === "new" ? <RowAction action={ignoreLink} id={item.id} label={t("Negeren")} busyLabel={t("Bezig…")} className="text-xs text-mu hover:underline" />
              : <RowAction action={restoreLink} id={item.id} label={filter === "accepted" ? t("Niet meer volgen") : t("Niet meer negeren")} busyLabel={t("Bezig…")} className="text-xs text-ac hover:underline"
                confirm={filter === "accepted" ? t("De poort niet meer volgen? De verbinding blijft in de topologie staan.") : undefined} />}
          </div></td>}
        </tr>
        {editor && filter === "new" && selected === item.id && <tr><td colSpan={6}>
          <ActionForm action={confirmLink} className="flex flex-wrap items-end gap-3 py-2 text-sm">
            <input type="hidden" name="id" value={item.id} />
            <div className="min-w-0"><label htmlFor="link-remote">{t("Apparaat op {port}", { port: item.local_port })}</label>
              <select id="link-remote" name="component_id" required defaultValue="" className="input mt-1"><option value="" disabled>{t("Kies een apparaat")}</option>
                {devices.filter((device) => device.id !== item.component_id).map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}</select></div>
            <ActionButton className="btn-primary">{t("Bevestigen")}</ActionButton>
            <p className="w-full text-xs text-mu">{t("Staat het er niet bij? Voeg het dan eerst toe aan de inventaris.")}</p>
          </ActionForm></td></tr>}
        </Fragment>)}
        {!links.length && <tr><td colSpan={editor ? 6 : 5} className="text-mu">{filter === "new" ? t("Geen voorstellen. Verbindingen verschijnen als een switch of router via SNMP wordt uitgelezen en daar LLDP of CDP aanstaat.") : t("Geen verbindingen in deze lijst.")}</td></tr>}
      </tbody>
    </table></div>
  </section>;
}
