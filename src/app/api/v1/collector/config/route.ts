import type { NextRequest } from "next/server";
import { collectorConfigSchema } from "@/lib/discovery";
import { deviceCall } from "@/lib/api-device";

export const dynamic = "force-dynamic";

/** POST /api/v1/collector/config: de collector vraagt welke subnetten hij nu mag scannen. */
export function POST(request: NextRequest) {
  return deviceCall(request, { maxBytes: 10_000, schema: collectorConfigSchema, event: "api.collector_config_failed",
    call: (client, token, payload, ipKey) => client.rpc("collector_config", { p_token: token, p_info: payload, p_ip_key: ipKey }) });
}
