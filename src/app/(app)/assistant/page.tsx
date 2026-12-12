import PageHeader from "@/components/PageHeader";
import Chat from "./Chat";
import { getT } from "@/lib/i18n/server";

export default async function Assistant() {
  const t = await getT();
  return (
    <div className="space-y-5">
      <PageHeader section={t("Inzicht")} title={t("AI-assistent")} description={t("Antwoorden komen uitsluitend uit de gegevens van je organisatie. De assistent voert nooit zelf wijzigingen door.")} />
      <Chat />
    </div>
  );
}
