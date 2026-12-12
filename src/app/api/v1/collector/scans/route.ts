import type { NextRequest } from "next/server";
import { MAX_REPORT_BYTES, collectorReportSchema } from "@/lib/discovery";
import { deviceCall } from "@/lib/api-device";

export const dynamic = "force-dynamic";

/** POST /api/v1/collector/scans: voortgang van een scan en de gevonden apparaten (hoogstens 256 per bericht). */
export function POST(request: NextRequest) {
  return deviceCall(request, { maxBytes: MAX_REPORT_BYTES, schema: collectorReportSchema, event: "api.collector_report_failed",
    call: (client, token, payload, ipKey) => client.rpc("collector_report", { p_token: token, p_payload: payload, p_ip_key: ipKey }) });
}
