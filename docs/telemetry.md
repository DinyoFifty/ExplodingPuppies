# Error reporting

## Local check

Use Node 24 after `npm ci`. All requests in the integration tests stay local.
The smoke test builds the real Vite reporter, dispatches a synthetic error,
and sends it to the Wrangler bundle in Miniflare. A local GitHub substitute
checks the request. The harness advances the duplicate interval and restarts
storage. It never contacts a live room or opens a public issue.

```sh
export VITE_BACKEND_URL=https://worker.invalid
export VITE_TELEMETRY_ENABLED=1
npm test
npm run build:worker
npm run test:worker
npm run build:pages
node scripts/check-live-build.mjs
node scripts/telemetry-preflight.mjs
```

The preflight checks working-tree credential patterns, release stamps,
workflow grants and browser output. It cannot attest to remote secrets or
their scopes. Keep local captures free of contact suggestions and AutoFill.

## Switches and permissions

All switches default off. Only the literal value `1` enables each one.

- Pages reads `VITE_TELEMETRY_ENABLED` at build time. Leave it unset for a
  client with no telemetry requests. Worker differences never gate protocol 1.
- Worker `TELEMETRY_ENABLED` controls POST and invariant reporting.
  Disabled POST returns 404. `GAME_DRAIN=1` also suspends reporting.
- Worker `GITHUB_ISSUES_ENABLED` controls new issue creation independently.
  Keep it off to retain local counts without posting. Store
  `TELEMETRY_GITHUB_TOKEN` only as a Worker secret. Limit a fine-grained token
  to DinyoFifty/ExplodingPuppies with Issues read/write and required metadata
  access. Never expose a token through Pages, Vite or a workflow variable.
- Set Worker `TELEMETRY_CLIENT_VERSION` to a verified public Pages build ID for
  attribution. Other browser IDs become `unverified`. An unexpected Worker
  stamp becomes `different`. Neither arbitrary UUIDs nor user text enter issues.

## Budgets and maintenance

Schema 1 groups by fixed event category across releases. Keep 15 allowed
steps, at most 1,024 bytes, one request in flight, six per minute and 20 per
page. Sample fetch, transport and art failures at 25%. Other categories use
100%. Suppress duplicates for 30 seconds. Honor Retry-After for at least one
minute. Three network or server failures open the circuit for five minutes.
A missing or denied endpoint stops the page. No retry queue or storage.

The separate `telemetry-v1` directory instance allows 60 browser and 60
internal reports per minute. Three observations at least 30 seconds apart
within an hour qualify. They need not represent three different players.
Cap issue attempts at three per rolling day. KV reserves each fingerprint
before POST. A 429 permits a fresh report after backoff. Lost responses,
other failed creates and interrupted reservations need manual review.
Check open and closed issues by fingerprint before any intervention.
Never reset the directory to retry. No automatic edits, closes or merges.

On schema changes review both validators, category collisions, persistent
keys, both build fingerprints, workflow paths and the mock issue. Keep
`/health` and Pages verification independent. Compare the current production
Worker against the intended Worker fingerprint only after separate approval.

Room rows, seat leases, deadlines and WebSocket attachments survive normal
hibernation. The serial queue and directory cache are disposable. Game ticks
use persisted times on requests. Alarms handle expiry and index retries.
A cold row without an alarm still fails closed. Investigate its warning
before any recovery. Intake never repairs a room or schedules a game timer.

## Private room diagnostics

Both features default off. In a local Worker environment set `TELEMETRY_ENABLED=1` and either or both of `ROOM_DIAGNOSTICS=1` and `ROOM_METRICS=1`. Drain mode suspends both. Keep issue creation disabled locally. No new browser request, public reader, issue payload or alarm is involved.

Run `npm run build:worker` and then `npm run -s inspect:room` to inspect a synthetic room. The Miniflare wrapper lives under tests only. For an interactive local match, pause the Worker debugger at the end of GameRoom.command. Evaluate `this.events?.inspect(this.ctx.storage.sql)` and `this.metrics` on that instance. There is no production inspection route.

The event ring keeps the newest 64 records in a separate SQLite table. The numeric format caps each record at 256 UTF-8 bytes and total event data at 16 KiB. SQLite also uses space for pages and table metadata. Sequence numbers survive cold restarts. Returning to the lobby, erasing a guest or purging the room clears history. Cold starts reset rejection throttling, dropped counts and performance counters.

The inspector decodes sequence, server time in seconds, transport, action, outcome, reason, revisions, steps, turns, phases, pending queue depth and transition flags. Actor is the one-based seat position at the time, with zero for system, shared or unknown actors. It has no stable link across rosters. Repeated rejections of a given kind are limited to one per 30 seconds. Routine unchanged polls and continuous hand or preview edits do not fill the ring. A failed recording cannot cancel a committed move.

| Metric | Initial warning threshold |
| --- | ---: |
| Room command, including queue wait and directory synchronization | 250 ms |
| One outgoing WebSocket frame | 64 KiB |
| One broadcast across all successful sends | 256 KiB |
| Open WebSockets | 24 |
| Serialized primary room | 256 KiB |

Warnings contain only the metric, measured value and limit. A warm room emits at most one warning per metric per minute, strictly above the threshold. Latency sampling includes writes, failures, slow requests and one in 100 ordinary unchanged reads. Byte counts use the existing UTF-8 JSON before compression, including the WebSocket envelope. Room size excludes checkpoints, presence, SQL overhead and runtime heap. Timings inside a Worker have limited clock resolution. Use the host benchmark for local elapsed time.
