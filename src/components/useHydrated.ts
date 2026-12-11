"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Geeft false in de server-HTML en true zodra React de pagina in de browser heeft overgenomen. Knoppen die alleen in
 * de browser werken zijn tot dan uitgeschakeld. Anders verstuurt de browser het formulier zelf, als GET met alle
 * velden in de URL, en lijkt de knop niets te doen. In ontwikkelmodus kan dat seconden duren.
 */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
