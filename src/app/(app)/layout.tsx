import Nav from "@/components/Nav";
import Brand from "@/components/Brand";
import { getContext } from "@/lib/org";
import { signOut } from "../login/actions";
import EnvironmentSwitch from "@/components/EnvironmentSwitch";
import FlashBanner from "@/components/FlashBanner";
import SwitchNotice from "@/components/SwitchNotice";
import ThemeToggle from "@/components/ThemeToggle";
import SubmitButton from "@/components/SubmitButton";
import Icon from "@/components/Icon";
import { currentThemeMode } from "@/lib/theme-server";
import { Suspense } from "react";

const ROLE = { admin: "Beheerder", engineer: "Engineer", viewer: "Alleen lezen" } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ org, user, role, environment }, mode] = await Promise.all([getContext(), currentThemeMode()]);
  return (
    <div className="shell">
      {environment === "demo" && <div className="env-stripe" aria-hidden="true" />}
      <aside className="sidebar">
        <div className="sidebar-brand"><Brand /></div>
        <Nav />
      </aside>
      <header className="topbar">
        <div className="topbar-org">
          <b>{org.name}</b>
          {environment === "demo" ? <span className="env-label is-demo">DEMO<span className="env-label-detail"> · fictieve gegevens</span></span> : <span className="env-label">PRODUCTIE</span>}
        </div>
        <form action={signOut} className="topbar-actions">
          <EnvironmentSwitch current={environment} />
          <span className="user-label">{user.email} · {ROLE[role]}</span>
          <ThemeToggle initial={mode} compact />
          <SubmitButton className="btn" aria-label="Uitloggen"><Icon name="logout" /><span className="hide-sm">Uitloggen</span></SubmitButton>
        </form>
      </header>
      <main className="page"><Suspense fallback={null}><FlashBanner /><SwitchNotice /></Suspense>{children}</main>
    </div>
  );
}
