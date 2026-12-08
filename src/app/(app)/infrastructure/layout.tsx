import InfrastructureTabs from "./InfrastructureTabs";

export default function InfrastructureLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Infrastructure management</p>
          <h1>IT Infrastructure</h1>
          <p className="lead mb-0">Central management, monitoring and discovery of your complete IT infrastructure.</p>
        </div>
      </header>
      <InfrastructureTabs />
      {children}
    </div>
  );
}
