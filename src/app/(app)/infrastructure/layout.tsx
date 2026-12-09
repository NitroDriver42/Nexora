import InfrastructureTabs from "./InfrastructureTabs";

export default function InfrastructureLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <header className="page-heading mb-0">
        <div>
          <h1>Infrastructuur</h1>
          <p className="text-sm">Apparaten, netwerk, software en metingen van je organisatie.</p>
        </div>
      </header>
      <InfrastructureTabs />
      {children}
    </div>
  );
}
