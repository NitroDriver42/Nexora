import AlertsTabs from "./AlertsTabs";

export default function AlertsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <header className="page-heading mb-0">
        <div>
          <h1>Alerts</h1>
          <p className="text-sm">Problemen die NEXORA meet met de alertregels. De regels worden elke minuut opnieuw beoordeeld.</p>
        </div>
      </header>
      <AlertsTabs />
      {children}
    </div>
  );
}
