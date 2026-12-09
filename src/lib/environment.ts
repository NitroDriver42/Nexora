export type Environment = "demo" | "production";

/** Cookie met de gekozen organisatie: de productie-organisatie of haar demo-omgeving (ADR 0001). */
export const ORG_COOKIE = "nexora_org";
/** Cookie van vóór fase 3; wordt bij het wisselen opgeruimd. */
export const LEGACY_ENVIRONMENT_COOKIE = "nexora_environment";

export type SandboxRef = { id: string; parent_id: string | null };

/**
 * Kiest de actieve organisatie. Alleen organisaties waar de gebruiker lid van is, of de
 * demo-omgeving van zo'n organisatie, komen in aanmerking; anders de eerste (productie).
 * De database (RLS) blijft de eindgrens; dit bepaalt alleen wat de app toont.
 */
export function pickActiveOrg(memberOrgIds: string[], wanted: string | undefined, sandbox: SandboxRef | null) {
  if (!memberOrgIds.length) return null;
  if (wanted && memberOrgIds.includes(wanted)) return { baseId: wanted, activeId: wanted };
  if (wanted && sandbox && sandbox.id === wanted && sandbox.parent_id && memberOrgIds.includes(sandbox.parent_id)) {
    return { baseId: sandbox.parent_id, activeId: sandbox.id };
  }
  return { baseId: memberOrgIds[0], activeId: memberOrgIds[0] };
}

/** Queryparameter waarmee de pagina na een wissel de bevestiging toont. */
export const SWITCHED_PARAM = "gewisseld";

const DETAIL_PATH = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/|$)/i;

/**
 * Waarheen na een omgevingswissel (master prompt §6.5). Filters en selecties (de querystring) vervallen;
 * een detailpagina hoort bij één omgeving, dus dan naar het dashboard.
 */
export function switchDestination(pathname: string, next: Environment): string {
  const local = pathname.startsWith("/") && !pathname.startsWith("//") && !pathname.includes("\\");
  const path = !local || DETAIL_PATH.test(pathname) ? "/dashboard" : pathname;
  return `${path}?${SWITCHED_PARAM}=${next}`;
}
