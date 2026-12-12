/**
 * Houdt bij of NEXORA iets laadt (ADR 0022). Twee soorten:
 * - navigatie: een andere pagina laden. De werkruimte toont dan de laadindicator (RouteLoader).
 * - activiteit: alles wat gegevens ophaalt of opslaat, ook op de achtergrond. Het logo in de bovenbalk pulseert dan.
 * De kern (createActivity) gebruikt geen DOM, zodat hij zonder browser te testen is.
 */
export type ActivityState = { readonly navigating: boolean; readonly busy: boolean };

type Timer = ReturnType<typeof setTimeout>;

export type ActivityOptions = {
  onChange: (state: ActivityState) => void;
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => Timer;
  clearTimer?: (timer: Timer) => void;
  /** Zo lang pulseert het logo minstens, zodat een snelle meting niet als flits voorbijkomt. */
  minBusy?: number;
  /** Een navigatie die nooit afrondt (een fout, een doorverwijzing naar hetzelfde adres) stopt na deze tijd. */
  maxNavigation?: number;
};

export type Activity = {
  readonly state: ActivityState;
  /** Begin van werk; roep de teruggegeven functie aan als het klaar is (meer dan één keer mag). */
  begin(): () => void;
  /** Houdt een belofte bij als werk. */
  track<T>(work: Promise<T>): Promise<T>;
  startNavigation(): void;
  endNavigation(): void;
};

export const MIN_BUSY_MS = 700;
export const MAX_NAVIGATION_MS = 12_000;

export function createActivity({
  onChange, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  minBusy = MIN_BUSY_MS, maxNavigation = MAX_NAVIGATION_MS,
}: ActivityOptions): Activity {
  let work = 0, navigating = false, busy = false, busySince = 0;
  let idleTimer: Timer | undefined, navigationTimer: Timer | undefined;
  let state: ActivityState = { navigating: false, busy: false };

  const emit = () => {
    if (state.navigating === navigating && state.busy === busy) return;
    state = { navigating, busy };
    onChange(state);
  };
  const settle = () => {
    idleTimer = undefined;
    if (work === 0 && !navigating) busy = false;
    emit();
  };
  const update = () => {
    if (work > 0 || navigating) {
      if (idleTimer) { clearTimer(idleTimer); idleTimer = undefined; }
      if (!busy) { busy = true; busySince = now(); }
    } else if (busy && !idleTimer) {
      const rest = minBusy - (now() - busySince);
      if (rest <= 0) busy = false;
      else idleTimer = setTimer(settle, rest);
    }
    emit();
  };
  const begin = () => {
    work += 1;
    update();
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      work -= 1;
      update();
    };
  };
  const endNavigation = () => {
    if (navigationTimer) { clearTimer(navigationTimer); navigationTimer = undefined; }
    if (!navigating) return;
    navigating = false;
    update();
  };
  return {
    get state() { return state; },
    begin,
    async track(promise) {
      const end = begin();
      try { return await promise; } finally { end(); }
    },
    startNavigation() {
      if (navigationTimer) clearTimer(navigationTimer);
      navigationTimer = setTimer(endNavigation, maxNavigation);
      navigating = true;
      update();
    },
    endNavigation,
  };
}

type Link = { href: string; target?: string; download?: boolean };
type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

/**
 * Laadt een klik op deze link een andere pagina van NEXORA in hetzelfde tabblad?
 * Niet bij een nieuw tabblad, een download, een ander domein, de API of alleen een anker op dezelfde pagina.
 */
export function startsNavigation(link: Link, click: Click, current: string): boolean {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return false;
  if (link.download || (link.target && link.target !== "_self")) return false;
  return leavesPage(link.href, current);
}

/** Gaat dit adres naar een andere pagina van NEXORA (ander pad of andere filters), en niet naar de API of een anker? */
export function leavesPage(href: string, current: string): boolean {
  let from: URL, to: URL;
  try { from = new URL(current); to = new URL(href, from); } catch { return false; }
  if (to.origin !== from.origin || to.pathname.startsWith("/api/")) return false;
  return to.pathname !== from.pathname || to.search !== from.search;
}

/* De gedeelde stand in de browser. Op de server gebeurt er niets: werk begint alleen in effecten en handlers. */
const listeners = new Set<() => void>();

export const activity = createActivity({
  onChange(next) {
    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.toggleAttribute("data-busy", next.busy);
      root.toggleAttribute("data-navigating", next.navigating);
    }
    listeners.forEach((listener) => listener());
  },
});

export function subscribeActivity(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
