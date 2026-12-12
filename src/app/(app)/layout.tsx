import Nav from "@/components/Nav";
import Brand from "@/components/Brand";
import { getContext } from "@/lib/org";
import { signOut } from "../login/actions";
import EnvironmentSwitch from "@/components/EnvironmentSwitch";
import FlashBanner from "@/components/FlashBanner";
import SwitchNotice from "@/components/SwitchNotice";
import Search from "@/components/Search";
import SubmitButton from "@/components/SubmitButton";
import Icon from "@/components/Icon";
import { NO_LIVE_STATE } from "@/lib/live";
import { logError } from "@/lib/log";
import { Suspense } from "react";
import Link from "next/link";
import { m } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

const ROLE = { admin: m("Beheerder"), engineer: m("Engineer"), viewer: m("Alleen lezen") } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, org, user, role, environment } = await getContext();
  const live = await supabase.rpc("live_state", { p_org: org.id }).maybeSingle();
  if (live.error) await logError("live.state_failed", live.error);
  const t = await getT();
  return (
    <div className="shell">
      {environment === "demo" && <div className="env-stripe" aria-hidden="true" />}
      <header className="topbar">
        <Link href="/dashboard" className="topbar-brand" aria-label={t("NEXORA, naar het overzicht")}><Brand /></Link>
        <div className="topbar-org">
          <b>{org.name}</b>
          {environment === "demo" ? <span className="env-label is-demo">{t("DEMO")}<span className="env-label-detail"> · {t("fictieve gegevens")}</span></span> : <span className="env-label">{t("PRODUCTIE")}</span>}
        </div>
        <Search role={role} />
        <form action={signOut} className="topbar-actions">
          <EnvironmentSwitch current={environment} />
          <span className="user-label">{user.email} · {t(ROLE[role])}</span>
          <SubmitButton className="btn" aria-label={t("Uitloggen")}><Icon name="logout" /><span className="hide-sm">{t("Uitloggen")}</span></SubmitButton>
        </form>
      </header>
      <aside className="sidebar">
        <Nav orgId={org.id} live={live.data ?? NO_LIVE_STATE} />
      </aside>
      <main className="page"><Suspense fallback={null}><FlashBanner /><SwitchNotice /></Suspense>{children}</main>
    </div>
  );
}
