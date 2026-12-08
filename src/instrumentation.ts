import type { Instrumentation } from "next";
import { describeError, writeLog } from "@/lib/log";

/** Elke onafgevangen serverfout als één JSON-regel, met request-id en route (zonder querystring). */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const id = request.headers["x-request-id"];
  writeLog("error", "request.unhandled_error", {
    request_id: Array.isArray(id) ? id[0] : id,
    method: request.method,
    path: request.path.split("?")[0],
    route: context.routePath,
    route_type: context.routeType,
    ...describeError(error),
  });
};
