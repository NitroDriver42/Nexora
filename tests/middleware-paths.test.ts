import { describe, expect, it } from "vitest";
import { isOpenPath } from "@/lib/supabase/middleware";

describe("isOpenPath", () => {
  it.each(["/login", "/welkom", "/auth/callback", "/api/health", "/api/v1/ingest", "/api/v1/enroll"])("%s is open", (path) => expect(isOpenPath(path)).toBe(true));
  it.each(["/dashboard", "/welkomx", "/welkom/x", "/loginx", "/api/assistant", "/api/health/x", "/authx", "/api/v10/ingest", "/api/v1x"])("%s vraagt een sessie", (path) => expect(isOpenPath(path)).toBe(false));
});
