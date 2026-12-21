# Batch 4 operations

## Local check

Use Node 24 after `npm ci`. All requests in the integration tests stay local.
The smoke test builds the real Vite reporter, dispatches a synthetic error,
and sends it to the Wrangler bundle in Miniflare. A local GitHub substitute
checks the request. The harness advances the duplicate interval and restarts
storage. It never contacts a live room or opens a public issue.

```sh
export VITE_BACKEND_URL=https://batch4.invalid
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
