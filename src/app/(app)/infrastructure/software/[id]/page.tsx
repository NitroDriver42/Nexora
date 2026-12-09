import Link from "next/link";
import { notFound } from "next/navigation";
import { getContext } from "@/lib/org";

export default async function SoftwareDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, orgId } = await getContext();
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
    ["Fabrikant", program.publisher],
    ["Versie", program.version],
    ["Categorie", program.category],
    ["Installatiedatum", program.install_date],
    ["Installatielocatie", program.install_location],
    ["Laatst gedetecteerd", new Date(program.inventoried_at).toLocaleString("nl-NL")],
  ] as const;
  return (
    <div className="space-y-4">
      <p className="text-sm"><Link href="/infrastructure/software" className="text-ac hover:underline">← Software-inventaris</Link></p>
      <section className="card">
        <p className="eyebrow">Softwaredetails</p><h2>{program.name}</h2>
        <p className="mt-1 text-sm">Geïnstalleerd op <Link className="text-ac hover:underline" href={`/infrastructure/environment/${device.id}`}>{device.name}</Link></p>
        <dl className="hardware-spec-grid">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Niet beschikbaar"}</dd></div>)}</dl>
      </section>
    </div>
  );
}
