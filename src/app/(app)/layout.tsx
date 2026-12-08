import Nav from "@/components/Nav";
import Brand from "@/components/Brand";
import { getContext } from "@/lib/org";
import { signOut } from "../login/actions";
import EnvironmentSwitch from "@/components/EnvironmentSwitch";
import FlashBanner from "@/components/FlashBanner";
import ThemeToggle from "@/components/ThemeToggle";
import SubmitButton from "@/components/SubmitButton";
import { Suspense } from "react";
import { getEnvironment } from "@/lib/org";

const ROLE = { admin: "Beheerder", engineer: "Engineer", viewer: "Alleen lezen" } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { org, user, role } = await getContext();
  const environment = await getEnvironment();
  return (
    <div className="shell">
      {environment === "production" && <div className="env-stripe" />}
      <header className="topbar">
        <div className="flex items-center gap-3"><Brand /> <span className="text-sm text-mu">{org.name}</span></div>
        <form action={signOut} className="topbar-actions">
          <EnvironmentSwitch initial={environment} /><span className="user-label">{user.email} · {ROLE[role]}</span>{environment === "production" && <b className="production-label">PRODUCTIE</b>}<ThemeToggle compact /><SubmitButton className="btn">Uitloggen</SubmitButton>
        </form>
      </header>
      <Nav />
      <main className="page"><Suspense fallback={null}><FlashBanner /></Suspense>{children}</main>
    </div>
  );
}
