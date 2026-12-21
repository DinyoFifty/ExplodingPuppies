# Batch 5 release | DinyoFifty/ExplodingPuppies

Released on main, December 20, 2026 ET. The handoff commit follows the audit.
Use git rev-parse main to identify the current tip.

- Batch 0 on GitHub `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Original Batch 4 merge `65ddc70411cb49d0cf9432acc7a843e3b8bfb2bc`
- Batch 5 start `086403017a070268393afe04bda87b8a97d9c63a`
- Replayed Batch 4 `2f31265be6e0d46000441426c505e72f4b3b3173`
- Worker source `a33fc4deecdd8fad6d859201358ae227d008b788`
- Pages source `823efc6d2399f08fe236251490142e8be2aab12c`
- Audit `457e6d6448e014f8efc20198f9d6cce00b0dba7a`

## Built

Replayed 13 local commits with approval. Each tree, message and ordered
parent mapping matched. [Batch audit](BATCH_5_AUDIT.md) lists the new SHAs,
reread evidence, churn, privacy checks and limits. No force push.

The old Worker accepted the new speed button but left its tier unchanged.
Held only Pages publication for the first push. Restored the workflow after
the Worker passed. Final code, workflows, lockfile, telemetry switches and
limits match the Batch 4 tree. No persistent release dependency.

## Verified

- Historical Worker check 156115143210 failed for 25b3365f. The live pair
  was fcd82521 / 30aaa0a9. Both have now been replaced.
- [Worker verification](https://github.com/DinyoFifty/ExplodingPuppies/actions/runs/50731181037)
  and Cloudflare build 156545267046 passed. Health returned 200, ready,
  no-store, correct Pages CORS and protocol 1. Body and header matched
  `451112eb-be04-0bed-74cd-9b468861663e`.
- [Pages release](https://github.com/DinyoFifty/ExplodingPuppies/actions/runs/50731361537)
  passed. HTML and service worker served `2000e0da-4c3e-e98e-a24a-5f9a0a9d0289`.
  All 61 public files matched local bytes, including 51 WebPs. The client
  embeds the correct Worker origin and release. No observed version split.
- Telemetry GET returned an empty 404 with Retry-After exposed, consistent
  with disabled intake. No live report, issue or secret change.
- Clean install, lint, TypeScript, 275/275 app and 3/3 Worker tests passed.
  Both Pages modes passed release and seven offline checks. Worker dry run,
  actionlint, 1,408 simulated games with snapshot checks and 2,400 turn-wait
  simulations passed. Node 24.22.1 with npm 10.9.2 also passed clean install,
  Worker build and all three Worker tests. The local upgrade retained the
  hand, match, host and speed. Old and new speed commands both worked.
- A local recheck failed with the telemetry flag unset against opt-in
  output. Both modes passed with matching flags. A fresh default build
  reproduced every byte of the verified Pages output.

## Footprint and latency

- Batch 4 tracked 259 files, 4,425,588 bytes. Pages totaled 3,242,726.
  Card backs account for 1,385,430. JS plus CSS fell from 540,421 to
  495,506 bytes. Inline See art fell from 99,108 to 31,568 base64 bytes.
  Two fallback assets intentionally also ship as files.
- Git history separately, before replay, held 388 past-only blobs totaling
  10,935,656 logical bytes and 2,477,775 packed bytes. The 47 old images
  account for 2,247,306 logical bytes. Pack and index were 5.38 MiB.
- Local Miniflare, 100 warm serial requests each. Median / p95 was
  3.12 / 4.80 ms for saved rooms and 3.74 / 5.59 ms for speed changes.
  These timings exclude real network and phone rendering. The first timing
  harness sent a destination instead of the current numeric tier. The corrected
  run asserted every tier change. See NEXT_BATCH.md for storage growth risks.

## Open risks

Five deferred npm findings remain, one high and four moderate. Physical
iPhone Safari, mobile network handoff, audio and storage growth need
follow-up. See [next checks](NEXT_BATCH.md). No new frozen-file conflict.
The owner confirmed publishing rights for the supplied art, title and avatars.
