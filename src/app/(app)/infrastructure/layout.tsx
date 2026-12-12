import PageHeader from "@/components/PageHeader";
import InfrastructureTabs from "./InfrastructureTabs";
import { getT } from "@/lib/i18n/server";

export default async function InfrastructureLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <div className="space-y-5">
      <div>
        <PageHeader title={t("Infrastructuur")} description={t("Apparaten, netwerk, software en metingen van je organisatie.")} />
        <InfrastructureTabs />
      </div>
      {children}
    </div>
  );
}
