import { headers } from "next/headers";

/** Het adres waarop de gebruiker NEXORA geopend heeft; voor voorbeelden en installatieopdrachten. */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "nexora.example"}`;
}
