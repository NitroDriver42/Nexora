import { headers } from "next/headers";
import { redirect } from "next/navigation";

export async function flashError(message: string): Promise<never> {
  const h = await headers();
  const referer = h.get("referer");
  const host = h.get("host");
  let target = "/dashboard";
  if (referer) {
    try {
      const url = new URL(referer);
      if (!host || url.host === host) {
        target = `${url.pathname}${url.search}`;
      }
    } catch {
      target = "/dashboard";
    }
  }
  const separator = target.includes("?") ? "&" : "?";
  redirect(`${target}${separator}fout=${encodeURIComponent(message.slice(0, 240))}`);
}
