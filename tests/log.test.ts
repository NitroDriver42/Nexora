import { describe, expect, it } from "vitest";
import { describeError, formatLog } from "@/lib/log";

describe("formatLog", () => {
  it("schrijft één JSON-regel zonder lege velden", () => {
    const line = formatLog("error", "db.action_failed", { request_id: "abc", empty: undefined }, new Date("2026-12-08T10:00:00Z"));
    expect(JSON.parse(line)).toEqual({ ts: "2026-12-08T10:00:00.000Z", level: "error", event: "db.action_failed", request_id: "abc" });
    expect(line).not.toContain("\n");
  });
});

describe("describeError", () => {
  it("neemt alleen naam, code, melding en digest over", () => {
    const error = Object.assign(new Error("kapot"), { code: "P0001", digest: "123", details: "geheime rij" });
    const fields = describeError(error);
    expect(fields).toEqual({ error_name: "Error", error_code: "P0001", error_message: "kapot", error_digest: "123" });
  });
  it("kort lange meldingen in", () => {
    expect(String(describeError({ message: "x".repeat(900) }).error_message)).toHaveLength(500);
  });
});
