import PageHeader from "@/components/PageHeader";
import AlertsTabs from "./AlertsTabs";
import { getT } from "@/lib/i18n/server";

export default async function AlertsLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <div className="space-y-5">
      <div>
        <PageHeader section={t("Opvolging")} title={t("Alerts")} description={t("Problemen die NEXORA meet met de alertregels. De regels worden elke minuut opnieuw beoordeeld.")} />
        <AlertsTabs />
      </div>
      {children}
    </div>
  );
}
