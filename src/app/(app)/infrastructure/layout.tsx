import PageHeader from "@/components/PageHeader";
import InfrastructureTabs from "./InfrastructureTabs";

export default function InfrastructureLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div>
        <PageHeader title="Infrastructuur" description="Apparaten, netwerk, software en metingen van je organisatie." />
        <InfrastructureTabs />
      </div>
      {children}
    </div>
  );
}
