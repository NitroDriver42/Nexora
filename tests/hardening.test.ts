import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextConfig } from "next";
// @ts-expect-error next.config.mjs is JavaScript zonder types; de vorm is NextConfig.
import rawConfig from "../next.config.mjs";

const nextConfig = rawConfig as NextConfig;

/** Beveiliging voor online gebruik (ADR 0024): regels die stil kunnen verdwijnen bij een latere wijziging. */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}
const sources = sourceFiles("src").map((path) => ({ path, text: readFileSync(path, "utf8") }));

describe("sessiecookies", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it("zijn httpOnly en sameSite lax, en alleen in productie secure", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const prod = (await import("@/lib/supabase/cookies")).SESSION_COOKIE_OPTIONS;
    expect(prod).toMatchObject({ path: "/", sameSite: "lax", httpOnly: true, secure: true });
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "development");
    expect((await import("@/lib/supabase/cookies")).SESSION_COOKIE_OPTIONS.secure).toBe(false);
  });

  it("worden door beide Supabase-clients op de server gebruikt", () => {
    for (const file of ["src/lib/supabase/server.ts", "src/lib/supabase/middleware.ts"]) {
      expect(readFileSync(file, "utf8")).toContain("cookieOptions: SESSION_COOKIE_OPTIONS");
    }
  });

  it("hebben geen Supabase-client in de browser nodig (anders breekt httpOnly het inloggen)", () => {
    expect(sources.filter(({ text }) => text.includes("createBrowserClient")).map(({ path }) => path)).toEqual([]);
  });
});

describe("beveiligingsheaders", () => {
  it("staan op elke route, met HSTS zonder includeSubDomains", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((rule) => rule.source === "/(.*)");
    const byKey = Object.fromEntries((all?.headers ?? []).map(({ key, value }) => [key, value]));
    expect(byKey["Strict-Transport-Security"]).toBe("max-age=63072000");
    expect(byKey["X-Frame-Options"]).toBe("DENY");
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });
});

describe("filters met een id uit de URL", () => {
  it("controleren het id als UUID voordat het in een PostgREST-filter gaat", () => {
    for (const file of ["src/app/(app)/infrastructure/environment/[id]/page.tsx", "src/app/(app)/infrastructure/environment/[id]/hardware/page.tsx"]) {
      const text = readFileSync(file, "utf8");
      const check = text.indexOf("if (!isUuid(id)) notFound();");
      expect(check, file).toBeGreaterThan(-1);
      expect(check, file).toBeLessThan(text.indexOf("supabase.from("));
    }
  });
});

describe("geheimen", () => {
  it("de service-role-sleutel wordt alleen in de beheerclient gelezen, en die komt nooit in clientcode", () => {
    const readers = sources.filter(({ text }) => text.includes("process.env.SUPABASE_SERVICE_ROLE_KEY")).map(({ path }) => path.replaceAll("\\", "/"));
    expect(readers).toEqual(["src/lib/supabase/admin.ts"]);
    // Een "use client"-bestand mag de beheerclient niet importeren, ook niet via een tussenmodule.
    const clientFiles = sources.filter(({ text }) => /^["']use client["']/m.test(text));
    for (const { path, text } of clientFiles) expect(text, path).not.toMatch(/@\/lib\/(supabase\/admin|accounts)["']/);
  });

  it("geen NEXT_PUBLIC_-variabele bevat een geheim", () => {
    const names = new Set(sources.flatMap(({ text }) => [...text.matchAll(/process\.env\.(NEXT_PUBLIC_[A-Z0-9_]+)/g)].map((match) => match[1])));
    expect([...names].sort()).toEqual(["NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_URL"]);
  });
});
