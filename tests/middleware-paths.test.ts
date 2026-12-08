import { describe, expect, it } from "vitest";
import { isOpenPath } from "@/lib/supabase/middleware";

describe("isOpenPath", () => {
  it.each(["/login", "/auth/callback", "/api/health"])("%s is open", (path) => expect(isOpenPath(path)).toBe(true));
  it.each(["/dashboard", "/loginx", "/api/assistant", "/api/health/x", "/authx"])("%s vraagt een sessie", (path) => expect(isOpenPath(path)).toBe(false));
});
