import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildCsp, THEME_SCRIPT_HASH } from "@/lib/csp";
import { parseThemeMode, themeClass, themeInitScript } from "@/lib/theme";

describe("thema-initscript", () => {
  it("staat met zijn sha256-hash in de CSP, anders blokkeert de browser het script", () => {
    const hash = createHash("sha256").update(themeInitScript).digest("base64");
    expect(THEME_SCRIPT_HASH).toBe(`sha256-${hash}`);
  });

  it("leest de modus uit data-mode (door de server gezet) en volgt het systeemthema", () => {
    expect(themeInitScript).toContain('getAttribute("data-mode")');
    expect(themeInitScript).toContain('addEventListener("change"');
    expect(themeInitScript).not.toContain("localStorage");
    expect(themeInitScript).not.toContain("skin");
  });
});

describe("parseThemeMode", () => {
  it("accepteert alleen light, dark en vista; al het andere is Systeem", () => {
    expect(parseThemeMode("light")).toBe("light");
    expect(parseThemeMode("dark")).toBe("dark");
    expect(parseThemeMode("vista")).toBe("vista");
    for (const value of ["system", "aero", "auto", "", undefined, null, "DARK", "Vista"]) expect(parseThemeMode(value)).toBe("system");
  });

  it("zet de klasse voor Donker en Vista al op de server; Systeem beslist in de browser", () => {
    expect(themeClass("dark")).toBe("dark");
    expect(themeClass("vista")).toBe("vista");
    expect(themeClass("light")).toBeUndefined();
    expect(themeClass("system")).toBeUndefined();
  });

  it("maakt Vista nooit donker, ook niet als het systeem donker is", () => {
    expect(themeInitScript).toContain('t!=="vista"');
  });
});

describe("buildCsp", () => {
  it("staat inline scripts van Next.js toe via de nonce en niet via unsafe-inline", () => {
    const csp = buildCsp("abc123", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc123'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("staat eval alleen in ontwikkeling toe", () => {
    expect(buildCsp("n", true)).toContain("'unsafe-eval'");
    // Een pagina in productie mag geen programma's op de computer van de gebruiker aanspreken.
    expect(buildCsp("n", false)).not.toMatch(/localhost|127\.0\.0\.1/);
    expect(buildCsp("n", true)).toContain("ws://localhost:*");
  });
});
