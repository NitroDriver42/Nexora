import { notFound } from "next/navigation";
import { getContext } from "@/lib/org";
import { canEdit } from "@/lib/types";
import { isUuid } from "@/lib/validate";
import { ALERTS } from "@/lib/alerts";
import { getT } from "@/lib/i18n/server";
import AlertInvestigation, { loadInvestigation } from "../Investigation";

/** Eén alert als eigen pagina: dezelfde onderzoeksweergave als het paneel naast de wachtrij, voor gedeelde links. */
export default async function AlertDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [{ supabase, orgId, role }, t] = await Promise.all([getContext(), getT()]);
  const data = await loadInvestigation(supabase, orgId, id, t);
  if (!data) notFound();
  return <AlertInvestigation data={data} editor={canEdit(role)} t={t} mode="page" close={ALERTS} />;
}
