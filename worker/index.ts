import { allowedOrigin, gameResponse } from './origin'
import { handle } from '../game/service'
import { gameBuild } from '../game/build'
import { cleanupWorker, entryHeaders, fresh } from './cache'
import { acceptGameSocket } from './game-socket'
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/sw.js" || path === "/service-worker.js") return cleanupWorker();
    const draining = () => env.GAME_DRAIN === "1";
    if (path === "/api/game" || path === "/api/game/socket") {
      const origin = allowedOrigin(request);
      if (request.headers.has("Origin") && !origin) return new Response(null, { status: 403 });
      const respond = (res: Response) => gameResponse(res, origin);
      if (request.method === "OPTIONS") return respond(new Response(null, { status: 204 }));
      if (draining() || !env.DB) {
        return respond(Response.json({ error: "Game server is restarting." }, { status: 503, headers: { "Retry-After": "3" } }));
      }
      if (url.searchParams.get("build") !== gameBuild) {
        return respond(Response.json({ error: "Game updated. Reload this room.", reload: true }, { status: 409, headers: fresh }));
      }
      if (path.endsWith("/socket")) return acceptGameSocket(request, env.DB, ctx, draining);
      if (request.method !== "POST") return respond(new Response(null, { status: 405 }));
      const reply = handle(request, env.DB);
      // Let moves accepted before a tab closes finish writing to D1.
      ctx.waitUntil(reply.then(() => undefined));
      return reply.then(respond);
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
    const response = runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    return Promise.resolve(response).then(entryHeaders);
  },
};

export default worker;
