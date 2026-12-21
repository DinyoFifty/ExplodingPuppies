# Batch 5 audit | Exploding Puppies

Scope covers the 64 commits reachable at the original Batch 4 tip. Both GitHub branches were ancestors. No history rewrite.

## Churn and gates

Each diff runs from the prior handoff to the next, starting at 247a278. Binary files count as paths only. The test column records prior reports.

| Batch | Paths | Added | Removed | Binary | App / Worker | Boundary |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| 0 | 3 | 136 | 0 | 0 | skipped | Docs only, pushed |
| 1 | 20 | 675 | 129 | 0 | 254 / 1 | Install, verifier and recovery, local |
| 2 | 16 | 691 | 281 | 0 | 259 / 1 | Safari and HUD, local |
| 3 | 62 | 644 | 165 | 49 | 265 / 1 | Art and dialogs, local |
| 4 | 23 | 1062 | 163 | 0 | 275 / 3 | Authorized offline fallback, local |

All five preflights appear in prior messages. Both handoffs pin the start and bootstrap or merge in every batch. Every STATUS separates Built and Verified.
GitHub stayed at Batch 0 until this release. Batch 4 recorded the failed deploy and stopped before live repair. No lockfile drift. One distinct no-touch skip, Landing in Batch 4, appears in both handoffs.

## Reads and context

AGENTS.md, STATUS.md and NEXT_BATCH.md recur as anchors. No complete tool trace was available. Exact assistant rereads, rg versus full dumps, byte caps and stop timing cannot be certified retrospectively. Batch 5 used rg and targeted ranges. Batch 0 reported one topic scan. No later scan is evidenced. Caps are 80 lines or 4,096 bytes, 2,048 redacted log bytes and 300 reply tokens. The three Batch 4 anchors total 11,299 bytes.

A replay of both releaseId calls per archived tree traced 190, 190, 195 and 198 distinct inputs in Batches 1 through 4. The exact recurring sets follow. These are automated reads.

- All four read every tracked file in the Batch 1 tree under app, components, db, drizzle, game, hooks, lib, public and worker. Also index.html, package-lock.json, package.json, pages.tsx, postcss.config.mjs, tsconfig.json, vite.pages.ts, wrangler.toml and scripts/{release,write-release}.mjs.
- Batches 3 and 4 also read public/backs/{deck,devil,god}.webp, public/cards/haunt-guide.webp and public/licenses/lucide.txt.
- Tests reference .github/workflows/worker.yml and work/worker-bundle/cloudflare.js in 1 through 4 and tests/card-art.sha256 in 3 and 4.

Repeated edits by batch, independent of reads, were STATUS.md and NEXT_BATCH.md (0-4), README.md (1-4), app/{page.tsx,transport.ts} (1,2,4), app/ui.tsx (1-3), app/{globals.css,play.tsx} and tests/board-ui.mjs (2,3), game/model.ts and tests/{durable,resilience}.mjs (1,2), game/{lifecycle,service}.ts, package.json and worker/cloudflare.ts (1,4).

The anchors limit context. Reusing one topic scan would avoid four searches compared with scanning once per batch. This is an estimate. The diffs grew, and no measured token counts support a savings claim.

## Privacy and history

A scan of 547 text blobs found no known credential patterns. All 98 WebP versions were game assets without EXIF, XMP or animation chunks. No capture files surfaced. Private or discarded frames remain unverified. Redaction and quota tests passed.

No tree contained byte-identical media at multiple paths. Older versions remain reachable. The evidence supports smaller inline images, with no measurable savings from duplicate file deletion.

## Approved replay

The original commits remain intact. Each fetched copy matched its source tree, message and ordered parent mapping. The last row is the temporary Pages hold.

| Local | GitHub |
| --- | --- |
| 665175fb233f | afe6c862f5e7 |
| f60f5611c7ea | 348d99c7129c |
| f64ce78b32ad | 05dd66c94e45 |
| 2dfa3470c2ce | 4b99ad278012 |
| 664ca71e1d9e | b8acbe1e008f |
| 3c57f0cf5a0d | b71918cc132c |
| f278b1deb912 | b0d200ac7757 |
| 88f680d0e4d6 | 492ea37700ac |
| 78445430e5c3 | fe686dc0bf5c |
| a577ce6f9693 | 6a307049c9ca |
| 907d69a58cc4 | 57f164d62888 |
| 65ddc70411cb | ee2e14436766 |
| 086403017a07 | 2f31265be6e0 |
| e05d59121949 | a33fc4deecdd |
