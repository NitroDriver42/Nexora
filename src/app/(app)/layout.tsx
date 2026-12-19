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
import { latestActivity } from "@/lib/live-server";
import { logError } from "@/lib/log";
import { Suspense } from "react";
import Link from "next/link";
import { m } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

const ROLE = { admin: m("Beheerder"), engineer: m("Engineer"), viewer: m("Alleen lezen") } as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, org, user, role, environment } = await getContext();
  // Demo: eerst de simulatie een stap laten zetten als die aan de beurt is (ADR 0027), dan de stand lezen.
  const demo = environment === "demo";
  if (demo) {
    const tick = await supabase.rpc("demo_tick", { p_org: org.id });
    if (tick.error) await logError("simulation.tick_failed", tick.error);
  }
  // De cursor: vanaf hier krijgt een open scherm een pop-up bij een nieuwe alert (ADR 0031).
  const [live, sim, cursor] = await Promise.all([
    supabase.rpc("live_state", { p_org: org.id }).maybeSingle(),
    demo ? supabase.from("demo_simulations").select("status").eq("org_id", org.id).maybeSingle() : Promise.resolve({ data: null }),
    latestActivity(supabase, org.id),
  ]);
  if (live.error) await logError("live.state_failed", live.error);
  const simRunning = sim.data?.status === "running";
  const t = await getT();
  return (
    <div className="shell">
      {environment === "demo" && <div className="env-stripe" aria-hidden="true" />}
      <header className="topbar">
        <Link href="/dashboard" className="topbar-brand" aria-label={t("NEXORA, naar het overzicht")}><Brand /></Link>
        <div className="topbar-org">
          <b>{org.name}</b>
          {environment === "demo" ? <span className="env-label is-demo">{t("DEMO")}<span className="env-label-detail"> · {t("fictieve gegevens")}</span></span> : <span className="env-label">{t("PRODUCTIE")}</span>}
          {demo && <Link href="/simulation" className={`env-sim${simRunning ? " is-running" : ""}`} title={simRunning ? t("Simulatie loopt") : t("Simulatie gepauzeerd")}>
            <span className="dot" aria-hidden="true" /><span className="sr-only xl:not-sr-only">{t("Simulatie")}</span><span className="sr-only">{simRunning ? t("loopt") : t("gepauzeerd")}</span></Link>}
        </div>
        <Search role={role} />
        <form action={signOut} className="topbar-actions">
          <EnvironmentSwitch current={environment} />
          <span className="user-label">{user.email} · {t(ROLE[role])}</span>
          <SubmitButton className="btn" aria-label={t("Uitloggen")}><Icon name="logout" /><span className="hide-sm">{t("Uitloggen")}</span></SubmitButton>
        </form>
      </header>
      <aside className="sidebar">
        <Nav orgId={org.id} live={live.data ?? NO_LIVE_STATE} cursor={cursor} />
      </aside>
      <main className="page"><Suspense fallback={null}><FlashBanner /><SwitchNotice /></Suspense>{children}</main>
    </div>
  );
}
