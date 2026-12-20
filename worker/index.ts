import handler from "vinext/server/fetch-handler";
import { handleBookingApi } from "../lib/booking-api";
import { prepareSecurity } from "./security";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const { request: protectedRequest, apply } = prepareSecurity(request, env);
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/") || path === "/api") {
      // Dispatch directly to preserve the Workers source metadata and streaming request body.
      return apply(await handleBookingApi(request));
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return apply(new Response(null, {status:405,headers:{Allow:"GET, HEAD"}}));
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(protectedRequest, env, ctx));
    return apply(response);
  },
};

export default worker;
