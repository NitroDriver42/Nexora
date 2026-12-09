import Chat from "./Chat";

export default function Assistant() {
  return (
    <>
      <h1>AI-assistent</h1>
      <p className="lead">Antwoorden komen uitsluitend uit de gegevens van je organisatie. De assistent voert nooit zelf wijzigingen door.</p>
      <Chat />
    </>
  );
}
