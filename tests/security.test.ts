import { describe, expect, it } from "vitest";
import { authRateLimitKeys, clientIp, safeNext, sha256Hex, waitMessage } from "@/lib/security";
import { translator } from "@/lib/i18n";

const nl = translator("nl");

const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("safeNext", () => {
  it("laat interne paden met query en hash door", () => {
    expect(safeNext("/risks")).toBe("/risks");
    expect(safeNext("/infrastructure/environment?env=test#top")).toBe("/infrastructure/environment?env=test#top");
  });
  it.each([
    "//evil.example", "/\\evil.example", "/%5Cevil.example", "/%2F%2Fevil.example", "https://evil.example",
    "evil.example", "/\tevil", "/\nevil", "", "/%E0%A4%A", "/" + "a".repeat(2048),
  ])("weigert %j", (value) => {
    expect(safeNext(value)).toBe("/dashboard");
  });
  it("gebruikt de fallback bij geen string", () => {
    expect(safeNext(null)).toBe("/dashboard");
    expect(safeNext(undefined, "/login")).toBe("/login");
  });
});

describe("clientIp", () => {
  it("neemt het eerste adres uit x-forwarded-for", () => {
    expect(clientIp(headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });
  it("valt terug op x-real-ip en daarna op onbekend", () => {
    expect(clientIp(headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(headers({}))).toBe("onbekend");
  });
});

describe("authRateLimitKeys", () => {
  it("geeft hex-hashes die de database accepteert, zonder leesbaar e-mailadres of IP", () => {
    const { ipKey, accountKey } = authRateLimitKeys("Iemand@Example.org ", "203.0.113.7");
    expect(ipKey).toMatch(/^[0-9a-f]{64}$/);
    expect(accountKey).toMatch(/^[0-9a-f]{64}$/);
    expect(accountKey).not.toContain("example");
  });
  it("normaliseert hoofdletters en spaties in het e-mailadres", () => {
    expect(authRateLimitKeys("A@B.nl", "1.1.1.1").accountKey).toBe(authRateLimitKeys(" a@b.nl ", "1.1.1.1").accountKey);
  });
  it("scheidt IP- en accountsleutels van elkaar", () => {
    const keys = authRateLimitKeys("a@b.nl", "1.1.1.1");
    expect(keys.ipKey).not.toBe(keys.accountKey);
    expect(keys.ipKey).toBe(sha256Hex("ip|1.1.1.1"));
  });
});

describe("waitMessage", () => {
  it("rondt naar boven af op hele minuten", () => {
    expect(waitMessage(1, nl)).toBe("Te veel pogingen. Probeer het over 1 minuut opnieuw.");
    expect(waitMessage(61, nl)).toBe("Te veel pogingen. Probeer het over 2 minuten opnieuw.");
  });
});
