# Development

Use Node.js 24 and run `npm ci` from the repository root. Run `npm run dev` to start the browser client and local Worker together at [127.0.0.1:4173/PuppyPanic/](http://127.0.0.1:4173/PuppyPanic/). Use `npm run dev:worker` for the backend alone.

## Source

| Area | Files |
| --- | --- |
| Card definitions, deck scaling, shared types | `game/model.ts` |
| Rules, actions, private views and bots | `game/engine.ts`, `game/memory.ts` |
| Round reports and table effects | `game/rounds.ts`, `app/reviews.tsx`, `app/effects.tsx` |
| Guest authentication and saved room state | `game/service.ts`, `worker/cloudflare.ts`, `app/identity.ts` |
| Home screen, lobby, table and prompts | `app/page.tsx`, `app/ui.tsx`, `app/play.tsx` |
| Layout and artwork | `app/globals.css`, `app/artwork.ts`, `public/cards/`, `public/dogs.webp` |
| Database and tests | `worker/sqlite.ts`, `tests/` |

## Guest data and deletion

The guest key grants access. Keep it out of URLs, cookies, logs and reports. The browser migrates old profile cookies into local storage and uses tab storage for recovery. When persistent storage is unavailable, closing the tab can end access.

Home → About & Legal → Delete My Data sends the current guest key and an explicit confirmation in a JSON POST. The directory revokes the key, removes the profile, preferences, results and feedback, and queues saved rooms in one transaction. Room cleanup in `worker/erasure.ts` removes the lease and updates both snapshots. A bot takes over in a shared match. The directory keeps the one-way revocation digest to reject late writes. A pending response means the client must retain its key and retry. A directory alarm also retries if the browser closes.

Test deletion with disposable guests only. Check that a second player can still resume, the retired guest cannot reconnect, and unrelated local storage survives. Never use a real player's saved browser profile for verification.

The local database starts empty. This repo contains source and assets only. Live player records, guest keys, deployment access, and production project IDs stay outside GitHub. Keep secret files and local databases out of commits.

## Checks

```sh
npm run lint
npx tsc --noEmit
npm test
npm run build
node scripts/check-live-build.mjs
npm run test:worker
```

The Worker tests load the bundle produced by `npm run build`. The build runs Wrangler in dry-run mode and writes the static client to `out/`.

The service tests use the room and directory schemas from `worker/sqlite.ts` in memory. The Worker tests run the built code with separate SQLite Durable Objects in Miniflare. They check HTTP and WebSocket handling, saved seats, draining and restart recovery. Run `npm run simulate` to check complete games for 2–10 players. Use `npm run simulate -- --extras --curse --snapshots` to include all eligible Extra Puppies, Curse and per-move saved-state checks. Twins enters the deal from three seats up.

Run `node tests/team-simulate.mjs 0 32` for the seeded Twins simulation. The two arguments are the first seed and round count. Each set of 32 successive seeds covers every ordered pair of team sizes from two to five with Zombie mode on and off. The simulation stages two legal opening mergers, restores the remaining dealt hands, then runs nine bots and one timed host. Every move checks card counts, lethal hazards and a full room save and reload. Replay one round by supplying its seed and a count of 1.

## Seeded stress tests

Run these locally with Node 24 after `npm ci`. No live backend or player data is used.

```sh
npm run stress:smoke
npm run -s stress:full -- --json > stress.json
npm run stress -- --seed 3000 --games 1000
npm run stress:replay -- 284
```

The full pass plays seeds 0 through 2999 and includes pinned scenarios once each. The smoke pass starts with 50 games. Both add any pinned seeds outside the range. Seeds 284 and 316 test Twins handoffs. Seeds 1624, 2164 and 524 exercise long turns and games. Seeds 90000 through 90004 use two human seats to test a private reorder overtaking an older command. Use `--seed` and `--games` for disjoint ranges. The read-only Game stress tests workflow runs smoke on relevant pull requests and accepts a range for manual runs.

Each seed selects 2–6 seats, settings, a host policy and a fault schedule. Engine randomness, player choices and network timing use separate streams. The host uses its own legal view. Bots and timed prompts run through the engine clock. At the opening and a mid-round checkpoint, the harness uses the command parser, room dispatcher and SQLite, then continues from the saved state. A very short game can finish before the scheduled disconnect. The separate Worker suite races duplicate draws in 25 concurrent local rooms and checks WebSocket views and recovery after restart.

`transitionsValidated` counts validated setup changes, gameplay moves and persisted service changes. `checks` also includes rejected requests and idle polls. Turn and game lengths count successful gameplay moves, including prompt resolutions. `mostTurns` records the highest engine turn number. Failures exit nonzero and include the seed, operation number, virtual time, recent operation kinds and replay command. Use the same checkout for replay.

The original 2–10 seat matrix accepts the same range flags, for example `npm run simulate -- --seed 20 --games 1 --extras --curse --snapshots`. The snapshot path continues from each decoded save. The Twins simulator retains its positional arguments.

## Hosting

GitHub Pages serves the client under the repository name. Assets load relative to the project directory. Invitations append `?room=CODE` to that directory and the service worker uses the same scope. Reshare invitations after a repository rename. On a new origin, players start with fresh browser storage.

Cloudflare runs `worker/cloudflare.ts`. Each room code selects a SQLite GameRoom Durable Object. The PlayerDirectory object stores profiles, preferences, saved-room summaries and round reports. Wrangler creates both namespaces from the v1 migration. No separate database setup is required. The client uses HTTPS for actions and WSS for snapshots. Only the game server can read the room’s private data.

GitHub Pages and Cloudflare Workers publish independently from `main`. The Pages workflow builds the static client for frontend changes, checks its HTML, CSS and service worker, then publishes it. Set the Actions variable `VITE_BACKEND_URL` to the HTTPS Worker origin. A missing origin stops a CI build. A local static build without an origin shows an offline message. Use `npm run dev` for a local client and Worker.

Cloudflare’s Git integration deploys backend changes. The Worker workflow checks health, CORS and the live release tag after backend or package changes. The tag includes the locked versions and integrity hashes of Zod and Wrangler. Cloudflare watches backend paths, so a package-only update can trigger verification without starting a deployment. Check the build watch paths before a standalone Worker dependency upgrade.

The Pages client uses API protocol 1. Its `game-build` meta tag and service worker identify the frontend release. The Worker reports its own release through `/health` and `X-Game-Build`. The two IDs can differ. Running `npm run build` locally builds Pages and performs a Wrangler dry run without publishing either target.

For local diagnostics, set `EP_DEBUG=1` when starting development or building a local Pages preview with `--mode development`. Phase, turn, visibility and audio transitions appear in the debug console. Release builds disable these logs.

See [telemetry](telemetry.md) for reporting controls and local checks, [dependencies](dependencies.md) for outstanding advisories, and [card artwork](cards.md) for the asset inventory.

## Room diagnostics and performance

After `npm run build:worker`, use `npm run -s inspect:room` for synthetic events and `npm run -s bench:rooms` for the paired Worker benchmark. See [private room diagnostics](telemetry.md#private-room-diagnostics) for switches, fields and thresholds.

The benchmark loads the same seeded five-seat match in separate Miniflare instances with recording off and on. Supply a previous local Worker bundle as an extra argument to include a baseline. The local wrapper bypasses admission throttling. Each variant warms up, then measures five rotating runs of 200 speed changes, unchanged polls and rejected draws. The JSON includes per-class percentiles, allocated SQLite bytes, logical payload sizes and the difference between median run p95 timings. The command fails on changed response sizes or enabled p95 above 1.15 times the disabled value plus 5 ms. These local round trips cannot establish production CPU, network or browser rendering costs.

Use `EP_STRESS_DIAGNOSTICS=1 npm run -s stress:full -- --json` to exercise both monitors on the SQLite service schedules. The same seed range should produce the same gameplay summary with or without instrumentation. Real broadcast sizes, socket counts and cold recovery are covered separately by `npm run test:worker`.
