# Deferred dependency advisories

Checked December 20, 2026 against the locked dependencies. Five npm findings trace to two advisories. Neither affected package appears in the GitHub Pages JavaScript bundle.

| Advisory | Affected package and layer | Why the update is deferred |
| --- | --- | --- |
| [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), high | `zod@3.25.76` ships in the Worker request validator. | Oversized collections can exhaust memory during validation. The first patched version is 4.6.6. The v3 record schema in `game/protocol.ts` requires migration. The Worker limits the input stream to 16 KiB and bounds collection lengths. These limits do not remove the advisory. |
| [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99), moderate | Development only. `drizzle-kit@0.31.10` → `@esbuild-kit/esm-loader@2.6.5` → `@esbuild-kit/core-utils@3.3.2` → `esbuild@0.18.20`. npm flags all four packages. | The affected development server can expose responses across origins. The game runs its local server through Wrangler. The loader requires esbuild 0.18.x, while the fix starts at 0.25.0. npm proposes downgrading Drizzle Kit to 0.18.1. Wait for a compatible loader replacement. |

## Upgrade checks

1. For Zod, migrate the record key and value definitions together. Run `npm test`, `npm run build`, `npm run test:worker`, `npm run build:legacy` and `npm run test:legacy`. Compare HTTP and WebSocket handling of legal moves, preference rules, malformed arrays, oversized bodies and reconnects to a saved room. Check that rejected input leaves the room version unchanged.
2. For Drizzle Kit, run `npm run db:generate` in a disposable checkout and compare the migration journal and SQL with the existing schema. Apply the migrations to empty and populated local SQLite copies. Run `node --test tests/service.mjs` and verify that profiles, active seats, checkpoints and lifetime totals survive. Confirm `npm ls esbuild --all` no longer shows an affected copy.
3. For either change, start with `npm ci`, run `npm run lint` and `npx tsc --noEmit`, then compare `npm audit` and `npm audit --omit=dev`. Check both bundles again before removing a finding.
