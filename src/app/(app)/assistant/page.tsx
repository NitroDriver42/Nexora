import PageHeader from "@/components/PageHeader";
import Chat from "./Chat";

export default function Assistant() {
  return (
    <div className="space-y-5">
      <PageHeader section="Inzicht" title="AI-assistent" description="Antwoorden komen uitsluitend uit de gegevens van je organisatie. De assistent voert nooit zelf wijzigingen door." />
      <Chat />
    </div>
  );
}
