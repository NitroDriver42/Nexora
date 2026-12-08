import { getContext, getEnvironment } from "@/lib/org";
import { canEdit, type AuditRow } from "@/lib/types";

const label = (r: AuditRow) => {
  const d = (r.new_data ?? r.old_data ?? {}) as Record<string, unknown>;
  return `${r.action} ${r.table_name}${d.name ? `: ${d.name}` : d.title ? `: ${d.title}` : ""}`;
};

export default async function Audit({ searchParams }: { searchParams: Promise<{ env?: string }> }) {
  const { env } = await searchParams;
  const environment = await getEnvironment(env);
  const { supabase, orgId, role } = await getContext();
  if (!canEdit(role)) return <><h1>Auditlog</h1><p className="lead">Alleen beheerders en engineers kunnen de auditlog bekijken.</p></>;
  const componentRows = await supabase.from("components").select("id").eq("org_id", orgId).eq("is_demo", environment === "test");
  const componentIds = ((componentRows.data ?? []) as { id: string }[]).map((component) => component.id);
  const rows = (componentIds.length
    ? ((await supabase.from("audit_log").select("*").eq("org_id", orgId).in("record_id", componentIds).order("created_at", { ascending: false }).limit(100)).data ?? [])
    : []) as AuditRow[];
  return (
    <>
      <h1>Auditlog</h1>
      <p className="lead">De laatste 100 wijzigingen, automatisch vastgelegd door de database.</p>
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[520px]"><thead><tr><th className="th">Tijd</th><th className="th">Wijziging</th><th className="th">Gebruiker</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.id}><td className="td whitespace-nowrap">{new Date(r.created_at).toLocaleString("nl-NL")}</td><td className="td">{label(r)}</td><td className="td text-mu">{r.user_id?.slice(0, 8) ?? "systeem"}</td></tr>)}
            {rows.length === 0 && <tr><td className="td text-mu" colSpan={3}>Nog geen wijzigingen.</td></tr>}
          </tbody></table>
      </div>
    </>
  );
}
