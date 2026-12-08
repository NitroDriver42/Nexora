import { describe, expect, it } from "vitest";
import { ALLOWED, allowedSet } from "@/lib/validate";
import { Constants } from "@/lib/database.types";
import { TYPES } from "@/lib/types";

describe("ALLOWED", () => {
  it("volgt de enums uit de database", () => {
    expect(ALLOWED.criticality.values).toEqual(Constants.public.Enums.criticality);
    expect(ALLOWED.memberRole.values).toEqual(Constants.public.Enums.member_role);
  });
  it("heeft voor elk apparaattype uit de database een Nederlandse naam", () => {
    for (const type of ALLOWED.componentType.values) expect(TYPES[type]).toBeTruthy();
  });
  it("weigert onbekende waarden", () => {
    const set = allowedSet(["a", "b"] as const);
    expect(set.has("a")).toBe(true);
    expect(set.has("c")).toBe(false);
  });
});
