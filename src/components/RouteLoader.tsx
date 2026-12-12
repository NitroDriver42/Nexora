"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { activity, startsNavigation, subscribeActivity } from "@/lib/activity";
import { NexoraLoader } from "./Loader";
import { useT } from "./I18nProvider";

const navigatingNow = () => activity.state.navigating;
const notNavigating = () => false;

/**
 * Toont de laadindicator over de werkruimte zolang een andere pagina laadt (ADR 0022). Een navigatie begint bij een
 * klik op een interne link, een GET-formulier (filters) of terug/vooruit, en eindigt zodra het adres verandert.
 * Bewust geen loading.tsx: dan zou Next.js de pagina streamen en geeft een onbekend apparaat status 200 in plaats van 404.
 */
export default function RouteLoader() {
  const t = useT();
  const navigating = useSyncExternalStore(subscribeActivity, navigatingNow, notNavigating);
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const shown = useRef(`${pathname}?${search}`);

  useEffect(() => {
    shown.current = `${pathname}?${search}`;
    activity.endNavigation();
  }, [pathname, search]);

  useEffect(() => {
    // Op window en in de bubbelfase: dan heeft een Link of een React-actie het standaardgedrag al overgenomen.
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (startsNavigation({ href: anchor.href, target: anchor.target, download: anchor.hasAttribute("download") }, event, window.location.href)) activity.startNavigation();
    };
    const onSubmit = (event: SubmitEvent) => {
      // Een formulier met een server-actie toont zelf dat het bezig is (SubmitButton, ActionForm).
      if (event.defaultPrevented || !(event.target instanceof HTMLFormElement)) return;
      const form = event.target;
      const method = (event.submitter?.getAttribute("formmethod") ?? form.method).toLowerCase();
      if (method === "get" && (!form.target || form.target === "_self")) activity.startNavigation();
    };
    const onPop = () => {
      if (`${window.location.pathname}?${window.location.search.replace(/^\?/, "")}` !== shown.current) activity.startNavigation();
    };
    // Terug naar een pagina uit de browsercache: die is er al.
    const onShow = (event: PageTransitionEvent) => { if (event.persisted) activity.endNavigation(); };
    window.addEventListener("click", onClick);
    window.addEventListener("submit", onSubmit);
    window.addEventListener("popstate", onPop);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("submit", onSubmit);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  return <>
    <div className="route-loader" data-active={navigating ? "" : undefined} aria-hidden="true">
      <div className="route-loader-plate">
        <NexoraLoader />
        <span className="route-loader-caption">{t("Gegevens ophalen…")}</span>
      </div>
    </div>
    <p className="sr-only" role="status">{navigating ? t("Gegevens ophalen…") : ""}</p>
  </>;
}
