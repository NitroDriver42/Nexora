export type Environment = "test" | "production";

/**
 * Bepaalt de omgeving uit een URL-parameter en de cookie `nexora_environment`.
 * Zonder geldige keuze is het productie: nieuwe apparaten mogen nooit ongemerkt
 * in de demo belanden. `demo` is de nieuwe naam voor `test` (ADR 0006, expand/contract).
 * Let op: dit is alleen een weergavefilter; de isolatie zelf komt in Fase 3 (ADR 0001).
 */
export function parseEnvironment(override: string | undefined, cookie: string | undefined): Environment {
  const pick = (value: string | undefined): Environment | null =>
    value === "production" ? "production" : value === "demo" || value === "test" ? "test" : null;
  return pick(override) ?? pick(cookie) ?? "production";
}
