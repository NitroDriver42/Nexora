import { describe, expect, it } from "vitest";
import { INVITE_VALID_HOURS, inviteExpiresAt, inviteLink, memberStatus, normalizeEmail, parseInviteType, passwordProblem, validTokenHash } from "@/lib/invite";
import { siteOrigin } from "@/lib/origin";

describe("normalizeEmail", () => {
  it("haalt spaties weg en maakt kleine letters", () => expect(normalizeEmail("  Lid@Voorbeeld.NL ")).toBe("lid@voorbeeld.nl"));
  it.each(["", "geen-at", "a@", "@b.nl", "twee@@b.nl", "spatie in@b.nl", null, undefined, 42])("weigert %s", (raw) => expect(normalizeEmail(raw)).toBeNull());
  it("weigert adressen langer dan 254 tekens", () => expect(normalizeEmail(`${"a".repeat(64)}@${"b".repeat(187)}.nl`)).toBeNull());
  it("accepteert precies 254 tekens", () => expect(normalizeEmail(`${"a".repeat(64)}@${"b".repeat(186)}.nl`)).not.toBeNull());
});

describe("inviteLink", () => {
  it("zet het token in de query van /welkom", () => {
    const url = new URL(inviteLink("https://nexora.example", "abcdef0123456789abcdef"));
    expect(url.origin).toBe("https://nexora.example");
    expect(url.pathname).toBe("/welkom");
    expect(url.searchParams.get("token_hash")).toBe("abcdef0123456789abcdef");
    expect(url.searchParams.has("type")).toBe(false);
  });
  it("noemt het type alleen bij een nieuwe link voor een bevestigd account", () => {
    expect(new URL(inviteLink("http://localhost:3000", "abcdef0123456789abcdef", "recovery")).searchParams.get("type")).toBe("recovery");
  });
});

describe("parseInviteType en validTokenHash", () => {
  it("kent alleen invite en recovery", () => {
    expect(parseInviteType("recovery")).toBe("recovery");
    expect(parseInviteType("signup")).toBe("invite");
    expect(parseInviteType(undefined)).toBe("invite");
  });
  it.each(["abcdef0123456789abcdef", "A-b_c".repeat(4)])("accepteert %s", (token) => expect(validTokenHash(token)).toBe(true));
  it.each(["kort", "a".repeat(129), "abcdef0123456789<script>", "abcdef0123456789 abc", 123, null])("weigert %s", (token) => expect(validTokenHash(token)).toBe(false));
});

describe("inviteExpiresAt", () => {
  it("ligt precies de geldigheidsduur verder", () => {
    const now = Date.UTC(2026, 11, 13, 9, 0, 0);
    expect(Date.parse(inviteExpiresAt(now)) - now).toBe(INVITE_VALID_HOURS * 3_600_000);
  });
});

describe("memberStatus", () => {
  it("is uitgenodigd tot de eerste keer inloggen", () => {
    expect(memberStatus({ last_sign_in_at: null })).toBe("invited");
    expect(memberStatus({ last_sign_in_at: "2026-12-13T09:00:00Z" })).toBe("active");
  });
});

describe("passwordProblem", () => {
  it("accepteert een goed wachtwoord dat twee keer gelijk is", () => expect(passwordProblem("lang-genoeg", "lang-genoeg")).toBeNull());
  it("vraagt minimaal 8 tekens", () => expect(passwordProblem("kort", "kort")).toBe("Kies een wachtwoord van minimaal 8 tekens."));
  it("telt bytes voor het maximum van 72", () => {
    expect(passwordProblem("a".repeat(72), "a".repeat(72))).toBeNull();
    expect(passwordProblem("é".repeat(37), "é".repeat(37))).toBe("Kies een wachtwoord van hoogstens 72 tekens.");
  });
  it("ziet een verschil tussen de twee velden", () => expect(passwordProblem("lang-genoeg", "lang-genoeG")).toBe("De twee wachtwoorden zijn niet gelijk."));
});

describe("siteOrigin", () => {
  it("gebruikt SITE_URL als die er is", () => expect(siteOrigin("https://nexora.example.nl/pad", "localhost:3000", null, null)).toBe("https://nexora.example.nl"));
  it("negeert een SITE_URL die geen webadres is", () => {
    expect(siteOrigin("javascript:alert(1)", "localhost:3000", null, null)).toBe("http://localhost:3000");
    expect(siteOrigin("geen url", "localhost:3000", null, null)).toBe("http://localhost:3000");
  });
  it("gebruikt http voor localhost en https voor andere hosts", () => {
    expect(siteOrigin(undefined, "localhost:3000", null, null)).toBe("http://localhost:3000");
    expect(siteOrigin(undefined, "127.0.0.1:3100", null, null)).toBe("http://127.0.0.1:3100");
    expect(siteOrigin(undefined, "nexora.example.nl", null, null)).toBe("https://nexora.example.nl");
  });
  it("volgt de proxy, met de eerste waarde van een lijst", () => {
    expect(siteOrigin(undefined, "intern:3000", "nexora.example.nl, intern", "https, http")).toBe("https://nexora.example.nl");
  });
  it("laat geen vreemde host of protocol in de link", () => {
    expect(siteOrigin(undefined, "localhost:3000", "kwaad.example/pad?x=", null)).toBe("http://localhost:3000");
    expect(siteOrigin(undefined, "localhost:3000", "user@kwaad.example", null)).toBe("http://localhost:3000");
    expect(siteOrigin(undefined, "localhost:3000", null, "javascript")).toBe("http://localhost:3000");
    expect(siteOrigin(undefined, null, null, null)).toBe("http://localhost:3000");
  });
});
