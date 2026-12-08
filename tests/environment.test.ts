import { describe, expect, it } from "vitest";
import { parseEnvironment } from "@/lib/environment";

describe("parseEnvironment", () => {
  it("valt zonder keuze terug op productie, nooit op demo", () => {
    expect(parseEnvironment(undefined, undefined)).toBe("production");
    expect(parseEnvironment("onzin", "ook-onzin")).toBe("production");
  });

  it("accepteert demo en de oude waarde test (overgangsperiode)", () => {
    expect(parseEnvironment("demo", undefined)).toBe("test");
    expect(parseEnvironment(undefined, "test")).toBe("test");
    expect(parseEnvironment(undefined, "demo")).toBe("test");
  });

  it("geeft de URL-parameter voorrang boven de cookie", () => {
    expect(parseEnvironment("production", "test")).toBe("production");
    expect(parseEnvironment("demo", "production")).toBe("test");
  });
});
