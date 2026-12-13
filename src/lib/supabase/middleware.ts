import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/lib/csp";
import { SESSION_COOKIE_OPTIONS } from "./cookies";

/** Publieke API voor apparaten en integraties: authenticatie met een token, nooit met een sessie (ADR 0012). */
export function isTokenApi(path: string) {
  return path === "/api/v1" || path.startsWith("/api/v1/");
}

/** Paden zonder sessie: inloggen, een uitnodiging activeren, de e-mailbevestiging, de health check en de token-API. */
export function isOpenPath(path: string) {
  return path === "/login" || path.startsWith("/login/") || path === "/welkom" || path.startsWith("/auth/") || path === "/api/health" || isTokenApi(path);
}

export async function updateSession(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development");
  const requestId = crypto.randomUUID();
  const path = request.nextUrl.pathname;
  // Next.js leest de nonce uit de request-header en zet die op zijn eigen inline scripts.
  const forward = () => {
    const headers = new Headers(request.headers);
    headers.set("content-security-policy", csp);
    headers.set("x-nonce", nonce);
    headers.set("x-request-id", requestId);
    return NextResponse.next({ request: { headers } });
  };
  const finish = <T extends NextResponse>(target: T): T => {
    target.headers.set("x-request-id", requestId);
    return target;
  };

  // De health check heeft geen sessie nodig; zo blijft hij snel en zonder Auth-aanroep.
  if (path === "/api/health" || isTokenApi(path)) return finish(forward());

  let response = forward();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = forward();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  // Ververste sessiecookies moeten ook mee op een redirect, anders raakt de nieuwe sessie zoek.
  const redirectTo = (url: URL) => {
    const target = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
    return finish(target);
  };

  if (!user && !isOpenPath(path)) {
    if (path.startsWith("/api/")) {
      return finish(NextResponse.json({ error: "Niet ingelogd" }, { status: 401 }));
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const next = `${path}${request.nextUrl.search}`;
    if (next !== "/" && next !== "/dashboard") url.searchParams.set("next", next);
    return redirectTo(url);
  }
  if (user && (path === "/login" || path.startsWith("/login/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return redirectTo(url);
  }
  response.headers.set("Content-Security-Policy", csp);
  return finish(response);
}
