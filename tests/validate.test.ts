import { describe, expect, it } from "vitest";
import { friendlyDbError, isUuid, validCidr, validIp, validMac } from "@/lib/validate";

describe("validatie", () => {
  it("valideert IPv4, IPv6, leeg en injectie", () => {
    expect(validIp("192.168.1.10")).toBe(true);
    expect(validIp("2001:db8::1")).toBe(true);
    expect(validIp("")).toBe(true);
    expect(validIp("999.2.3.4")).toBe(false);
    expect(validIp("192.168.1.1'; DROP TABLE users;--")).toBe(false);
  });
  it("valideert MAC-adressen met dubbele punten of streepjes", () => {
    expect(validMac("00:11:22:33:44:55")).toBe(true);
    expect(validMac("00-11-22-33-44-55")).toBe(true);
    expect(validMac("001122334455")).toBe(false);
  });
  it("valideert CIDR-notatie en bereik", () => {
    expect(validCidr("192.168.0.0/24")).toBe(true);
    expect(validCidr("2001:db8::/64")).toBe(true);
    expect(validCidr("10.0.0.0/33")).toBe(false);
    expect(validCidr("geen subnet")).toBe(false);
  });
  it("valideert UUID's", () => {
    expect(isUuid("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isUuid("niet-een-id")).toBe(false);
  });
  it("maakt databasefouten veilig en geeft Nederlandse meldingen", () => {
    expect(friendlyDbError({ code: "P0001", message: "Alleen beheerders mogen dit." })).toBe("Alleen beheerders mogen dit.");
    expect(friendlyDbError({ code: "42501", message:"row-level security" })).toBe("Je hebt geen rechten voor deze actie.");
    expect(friendlyDbError({ code: "23505", message:"duplicate" })).toContain("Dit bestaat al");
    expect(friendlyDbError({ code: "23503", message:"foreign key" })).toContain("niet (meer)");
    expect(friendlyDbError({ code:"XX000", message:"secret column password=xxx" })).not.toContain("password");
  });
});
