import { allowedOrigin, gameResponse } from '../../../worker/origin'
import { handle } from '../../../game/service'
import { gameBuild } from '../../../game/build'
import { cleanupWorker, entryHeaders, fresh } from '../../../worker/cache'
import { acceptGameSocket } from './game-socket'
import handler from "vinext/server/fetch-handler";

const worker = {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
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
    return Promise.resolve(handler.fetch(request, env, ctx)).then(entryHeaders);
  },
};

export default worker;
