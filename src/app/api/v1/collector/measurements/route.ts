import type { NextRequest } from "next/server";
import { MAX_MEASURE_BYTES, collectorMeasureSchema } from "@/lib/discovery";
import { deviceCall } from "@/lib/api-device";

export const dynamic = "force-dynamic";

/** POST /api/v1/collector/measurements: geeft de te meten apparaten en neemt metingen, poorten en buren aan. */
export function POST(request: NextRequest) {
  return deviceCall(request, { maxBytes: MAX_MEASURE_BYTES, schema: collectorMeasureSchema, event: "api.collector_measure_failed",
    call: (client, token, payload, ipKey) => client.rpc("collector_measure", { p_token: token, p_payload: payload, p_ip_key: ipKey }) });
}
