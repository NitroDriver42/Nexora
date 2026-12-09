import Nav from "@/components/Nav";
import Brand from "@/components/Brand";
import { getContext } from "@/lib/org";
import { signOut } from "../login/actions";
import EnvironmentSwitch from "@/components/EnvironmentSwitch";
import FlashBanner from "@/components/FlashBanner";
import SwitchNotice from "@/components/SwitchNotice";
import ThemeToggle from "@/components/ThemeToggle";
import SubmitButton from "@/components/SubmitButton";
import { Suspense } from "react";

const ROLE = { admin: "Beheerder", engineer: "Engineer", viewer: "Alleen lezen" } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { org, user, role, environment } = await getContext();
  return (
    <div className="shell">
      {environment === "demo" && <div className="env-stripe" aria-hidden="true" />}
      <header className="topbar">
        <div className="flex items-center gap-3"><Brand /> <span className="text-sm text-mu">{org.name}</span></div>
        <form action={signOut} className="topbar-actions">
          <EnvironmentSwitch current={environment} /><span className="user-label">{user.email} · {ROLE[role]}</span>{environment === "demo" ? <b className="env-label is-demo">DEMO<span className="env-label-detail"> · fictieve gegevens</span></b> : <b className="env-label">PRODUCTIE</b>}<ThemeToggle compact /><SubmitButton className="btn">Uitloggen</SubmitButton>
        </form>
      </header>
      <Nav />
      <main className="page"><Suspense fallback={null}><FlashBanner /><SwitchNotice /></Suspense>{children}</main>
    </div>
  );
}
