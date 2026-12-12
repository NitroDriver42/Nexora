import Link from "next/link";
import Status from "@/components/Status";
import { getContext } from "@/lib/org";
import { requestOrigin } from "@/lib/origin";
import { relativeTime } from "@/lib/monitoring-status";
import { deviceHref } from "@/lib/routes";
import { EnrollmentForm, IntegrationKeyForm, RevokeButton } from "./SecretForms";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n";

const when = (iso: string | null, t: T) => iso ? <time dateTime={iso} title={t.dateTime(iso, { timeZone: "Europe/Amsterdam" })}>{relativeTime(iso, t)}</time> : <span className="text-mu">{t("Nooit")}</span>;
const date = (iso: string, t: T) => t.date(iso, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Amsterdam" });

async function KeyState({ revokedAt, expiresAt }: { revokedAt: string | null; expiresAt?: string | null }) {
  const t = await getT();
  if (revokedAt) return <Status severity="unknown" label={t("Ingetrokken")} />;
  if (expiresAt && new Date(expiresAt) <= new Date()) return <Status severity="warning" label={t("Verlopen")} />;
  return <Status severity="ok" label={t("Actief")} />;
}

export default async function Integrations({ searchParams }: { searchParams: Promise<{ apparaat?: string | string[] }> }) {
  const { apparaat } = await searchParams;
  const [{ supabase, orgId, role, environment }, t] = await Promise.all([getContext(), getT()]);
  const intro = <div className="page-heading"><div><p className="page-kicker">{t("Beheer")}</p><h1>{t("Integraties")}</h1><p className="lead mb-0">{t("Apparaten en systemen die zelf gegevens aan NEXORA leveren, en de sleutels waarmee dat gebeurt.")}</p></div></div>;
  if (environment !== "production") return <>{intro}<section className="panel panel-body text-sm">{t("In de demo-omgeving komen geen echte gegevens binnen en worden geen sleutels gemaakt. Schakel naar Productie om apparaten aan te sluiten.")}</section></>;
  if (role !== "admin") return <>{intro}<section className="panel panel-body text-sm">{t("Alleen beheerders zien en beheren sleutels en apparaatkoppelingen.")}</section></>;

  const origin = await requestOrigin();
  const [devices, credentials, tokens, keys] = await Promise.all([
    supabase.from("components").select("id,name").eq("org_id", orgId).order("name").limit(2000),
    supabase.from("device_credentials").select("id,component_id,prefix,agent_version,created_at,last_used_at,revoked_at,revoked_reason,components!device_credentials_component_id_org_id_fkey(name)")
      .eq("org_id", orgId).order("created_at", { ascending: false }).limit(200),
    supabase.from("enrollment_tokens").select("id,component_id,prefix,created_at,expires_at,components!enrollment_tokens_component_id_org_id_fkey(name)")
      .eq("org_id", orgId).is("used_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
    supabase.from("integration_keys").select("id,name,prefix,created_at,expires_at,last_used_at,revoked_at").eq("org_id", orgId).order("created_at", { ascending: false }),
  ]);
  for (const result of [devices, credentials, tokens, keys]) if (result.error) throw new Error(result.error.message);
  const nameOf = (row: { components: unknown }) => (row.components as { name: string } | null)?.name ?? t("Onbekend apparaat");
  const activeCredentials = (credentials.data ?? []).filter((c) => !c.revoked_at);
  const pastCredentials = (credentials.data ?? []).filter((c) => c.revoked_at).slice(0, 20);

  return <>
    {intro}
    <div className="space-y-4">
      <section className="panel" aria-labelledby="aansluiten">
        <div className="panel-head"><h2 id="aansluiten" className="text-sm font-semibold">{t("Apparaat aansluiten")}</h2></div>
        <div className="panel-body space-y-3">
          <p className="text-sm text-mu">{t("Maak een eenmalig token voor een apparaat uit de inventaris. Het apparaat ruilt het in voor een eigen sleutel en stuurt daarna heartbeats, metingen en inventaris. Opnieuw aansluiten vervangt de vorige sleutel.")}</p>
          <EnrollmentForm devices={devices.data ?? []} origin={origin} selected={(devices.data ?? []).find((d) => d.id === apparaat)?.id} />
          {(tokens.data ?? []).length > 0 && <div>
            <h3 className="mt-2 text-xs font-medium text-mu">{t("Openstaande tokens")}</h3>
            <ul className="mt-1 divide-y divide-ln border-y border-ln text-sm">{(tokens.data ?? []).map((token) =>
              <li key={token.id} className="flex items-center justify-between gap-3 py-1.5"><span>{nameOf(token)} <span className="mono text-mu">{token.prefix}…</span> <span className="text-mu">{t("geldig tot {time}", { time: t.dateTime(token.expires_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }) })}</span></span><RevokeButton kind="enrollment_token" id={token.id} what={t("Token voor {name}", { name: nameOf(token) })} /></li>)}
            </ul>
          </div>}
        </div>
      </section>

      <section className="panel" aria-labelledby="gekoppeld">
        <div className="panel-head"><h2 id="gekoppeld" className="text-sm font-semibold">{t("Aangesloten apparaten ({n})", { n: activeCredentials.length })}</h2></div>
        <div className="overflow-x-auto"><table className="data-table">
          <thead><tr><th scope="col">{t("Apparaat")}</th><th scope="col">{t("Sleutel")}</th><th scope="col">{t("Agent")}</th><th scope="col">{t("Aangesloten")}</th><th scope="col">{t("Laatst gebruikt")}</th><th scope="col">{t("Status")}</th><th scope="col"><span className="sr-only">{t("Actie")}</span></th></tr></thead>
          <tbody>
            {[...activeCredentials, ...pastCredentials].map((c) => <tr key={c.id}>
              <th scope="row" className="font-medium"><Link href={deviceHref(c.component_id)} className="hover:underline">{nameOf(c)}</Link></th>
              <td className="mono text-xs">{c.prefix}…</td><td>{c.agent_version ?? <span className="text-mu">{t("Onbekend")}</span>}</td>
              <td>{date(c.created_at, t)}</td><td>{when(c.last_used_at, t)}</td>
              <td><KeyState revokedAt={c.revoked_at} />{c.revoked_reason && <div className="sub">{c.revoked_reason}</div>}</td>
              <td className="text-right">{!c.revoked_at && <RevokeButton kind="device_credential" id={c.id} what={t("De sleutel van {name}", { name: nameOf(c) })} />}</td>
            </tr>)}
            {!credentials.data?.length && <tr><td colSpan={7} className="text-mu">{t("Nog geen apparaten aangesloten.")}</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="panel" aria-labelledby="sleutels">
        <div className="panel-head"><h2 id="sleutels" className="text-sm font-semibold">{t("API-sleutels")}</h2></div>
        <div className="panel-body space-y-3">
          <p className="text-sm text-mu">{t("Voor systemen die namens de organisatie gegevens sturen, zoals een bestaande monitoringtool. Het apparaat wordt dan herkend aan component_id, agent-id, serienummer, MAC-adres of hostname; bij twijfel weigert NEXORA en voegt niets stilletjes samen.")}</p>
          <IntegrationKeyForm />
        </div>
        <div className="overflow-x-auto"><table className="data-table">
          <thead><tr><th scope="col">{t("Naam")}</th><th scope="col">{t("Sleutel")}</th><th scope="col">{t("Gemaakt")}</th><th scope="col">{t("Verloopt")}</th><th scope="col">{t("Laatst gebruikt")}</th><th scope="col">{t("Status")}</th><th scope="col"><span className="sr-only">{t("Actie")}</span></th></tr></thead>
          <tbody>
            {(keys.data ?? []).map((k) => <tr key={k.id}>
              <th scope="row" className="font-medium">{k.name}</th><td className="mono text-xs">{k.prefix}…</td><td>{date(k.created_at, t)}</td>
              <td>{k.expires_at ? date(k.expires_at, t) : <span className="text-mu">{t("Tot intrekken")}</span>}</td><td>{when(k.last_used_at, t)}</td>
              <td><KeyState revokedAt={k.revoked_at} expiresAt={k.expires_at} /></td>
              <td className="text-right">{!k.revoked_at && <RevokeButton kind="integration_key" id={k.id} what={t("Sleutel \"{name}\"", { name: k.name })} />}</td>
            </tr>)}
            {!keys.data?.length && <tr><td colSpan={7} className="text-mu">{t("Nog geen API-sleutels.")}</td></tr>}
          </tbody>
        </table></div>
      </section>
    </div>
  </>;
}
