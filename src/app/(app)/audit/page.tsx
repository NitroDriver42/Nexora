import PageHeader from "@/components/PageHeader";
import { getContext } from "@/lib/org";
import { canEdit, type AuditRow } from "@/lib/types";

const label = (r: AuditRow) => {
  const d = (r.new_data ?? r.old_data ?? {}) as Record<string, unknown>;
  return `${r.action} ${r.table_name}${d.name ? `: ${d.name}` : d.title ? `: ${d.title}` : ""}`;
};

export default async function Audit() {
  const { supabase, orgId, role } = await getContext();
  if (!canEdit(role)) return <PageHeader section="Inzicht" title="Auditlog" description="Alleen beheerders en engineers kunnen de auditlog bekijken." />;
  // Ook verwijderde apparaten: hun laatste regel zegt juist wie ze verwijderde.
  const rows = ((await supabase.from("audit_log").select("*").eq("org_id", orgId).eq("table_name", "components").order("created_at", { ascending: false }).limit(100)).data ?? []) as AuditRow[];
  return (
    <div className="space-y-5">
      <PageHeader section="Inzicht" title="Auditlog" description="De laatste 100 wijzigingen, automatisch vastgelegd door de database." />
      <div className="panel overflow-x-auto">
        <table className="data-table min-w-[520px]"><thead><tr><th scope="col" className="w-48">Tijd</th><th scope="col">Wijziging</th><th scope="col" className="w-32">Gebruiker</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.id}><td className="whitespace-nowrap font-mono text-xs text-mu">{new Date(r.created_at).toLocaleString("nl-NL")}</td><td>{label(r)}</td><td className="font-mono text-xs text-mu">{r.user_id?.slice(0, 8) ?? "systeem"}</td></tr>)}
            {rows.length === 0 && <tr><td className="text-mu" colSpan={3}>Nog geen wijzigingen.</td></tr>}
          </tbody></table>
      </div>
    </div>
  );
}
