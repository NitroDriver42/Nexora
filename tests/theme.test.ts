import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildCsp, THEME_SCRIPT_HASH } from "@/lib/csp";
import { themeInitScript } from "@/lib/theme";

describe("thema-initscript", () => {
  it("staat met zijn sha256-hash in de CSP, anders blokkeert de browser het script", () => {
    const hash = createHash("sha256").update(themeInitScript).digest("base64");
    expect(THEME_SCRIPT_HASH).toBe(`sha256-${hash}`);
  });

  it("leest localStorage alleen binnen try/catch en volgt het systeemthema", () => {
    expect(themeInitScript).toMatch(/try\{[^}]*localStorage\.getItem\("skin"\)/);
    expect(themeInitScript).toContain('addEventListener("change"');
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
  });
});
