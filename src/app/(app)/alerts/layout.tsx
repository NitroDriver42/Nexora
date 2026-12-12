import PageHeader from "@/components/PageHeader";
import AlertsTabs from "./AlertsTabs";

export default function AlertsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div>
        <PageHeader section="Opvolging" title="Alerts" description="Problemen die NEXORA meet met de alertregels. De regels worden elke minuut opnieuw beoordeeld." />
        <AlertsTabs />
      </div>
      {children}
    </div>
  );
}
