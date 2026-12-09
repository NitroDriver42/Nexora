/**
 * Vaste routes voor de infrastructuur (master prompt §7): één inventaris en één detailpagina per apparaat.
 * Oude routes (/components, /hardware, /infrastructure/hardware, /infrastructure/topology) verwijzen door
 * via next.config.mjs.
 */
export const INVENTORY = "/infrastructure/environment";
export const TOPOLOGY = "/topology";
export const deviceHref = (id: string) => `${INVENTORY}/${id}`;
export const deviceHardwareHref = (id: string) => `${INVENTORY}/${id}/hardware`;
