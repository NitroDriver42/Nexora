import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext } from "@/lib/org";
import { m } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export default async function SoftwareDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ supabase, orgId }, t] = await Promise.all([getContext(), getT()]);
  const { data: program, error } = await supabase.from("software_inventory")
    .select("id, component_id, name, publisher, version, install_date, install_location, category, inventoried_at")
    .eq("org_id", orgId).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!program) notFound();
  const { data: device, error: deviceError } = await supabase.from("components")
    .select("id, name").eq("org_id", orgId).eq("id", program.component_id).maybeSingle();
  if (deviceError) throw new Error(deviceError.message);
  if (!device) notFound();
  const rows = [
    [m("Fabrikant"), program.publisher],
    [m("Versie"), program.version],
    [m("Categorie"), program.category],
    [m("Installatiedatum"), program.install_date],
    [m("Installatielocatie"), program.install_location],
    [m("Laatst gedetecteerd"), t.dateTime(program.inventoried_at)],
  ] as const;
  return (
    <div className="space-y-4">
      <p className="text-sm"><Link href="/infrastructure/software" className="text-ac hover:underline">← {t("Software-inventaris")}</Link></p>
      <section className="card">
        <p className="eyebrow">{t("Softwaredetails")}</p><h2>{program.name}</h2>
        <p className="mt-1 text-sm">{t("Geïnstalleerd op")} <Link className="text-ac hover:underline" href={`/infrastructure/environment/${device.id}`}>{device.name}</Link></p>
        <dl className="hardware-spec-grid">{rows.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value || t("Niet beschikbaar")}</dd></div>)}</dl>
      </section>
    </div>
  );
}
