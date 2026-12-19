import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}
// Het logo in het tabblad (icon.svg, apple-icon) moet ook zonder sessie laden, net als favicon.ico.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon).*)"] };
