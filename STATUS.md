# Batch 4 status

DinyoFifty/ExplodingPuppies on local `main`. Handoff follows the merge.
Print the current tip separately. Earlier evidence is in the Batch 3 handoff.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Target Git commit `247a27877b2a499f7bfa341f05e37410f5778952`
- Last checked GitHub main `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Batch 3 merge `78445430e5c34528ba1a5f5189e6520bea6c9f0d`
- Batch 3 handoff and Batch 4 start `a577ce6f9693d48e110f8c56c8b9258f3660e20b`
- Batch 4 implementation `907d69a58cc403f329b35edeabc6df505b0aaf0c`
- Batch 4 merge `65ddc70411cb49d0cf9432acc7a843e3b8bfb2bc`

## Built

- Merged `batch-4-telemetry` locally. Pages hooks cover uncaught errors,
  rejections, failed game fetches and fail-closed paths. Keep 15 allowed
  steps, client and expected Worker versions and schema 1. Drop user text,
  URLs, credentials, contact and AutoFill data before grouping. Room logs
  omit codes. Added sampling, quotas, backoff and a circuit breaker.
- Added Worker intake, bounded invariant warnings, a separate durable
  counter store and a fenced ChatGPT triage prompt. Three observations
  within an hour can reserve one issue. No automatic close, edit or merge.
  All switches default off. See [TELEMETRY.md](TELEMETRY.md).
- Pages receives one public switch and watches the schema. No Worker
  verifier, auto-fix, auto-merge, lockfile or generated output changes.

## Verified locally

- Clean install, TypeScript, lint, 275/275 app tests, 3/3 Worker tests,
  Wrangler dry run, both Pages builds, release checks and whitespace passed.
  No skipped tests. The first mock POST exposed an unsupported redirect
  mode. Manual redirects passed without forwarding credentials.
- Three synthetic errors across a restart produced one mock issue.
  The 61st browser report returned 429. A missing persisted room alarm
  emitted one warning and kept the existing 404. Normal cold recovery,
  leases, rejoin, hand privacy and lobby/match expiry checks passed.
- Seven offline preflight checks passed for each mode. No known secret
  patterns in 206 text files. No issue token binding in the browser build.
  No workflow issue-write grant. The local proxy warning was nonfatal.
- Local origin `https://batch4.invalid`. Pages off
  `2000e0da-4c3e-e98e-a24a-5f9a0a9d0289`, on
  `e584f112-cff1-cf7c-21ec-b9e935ce1e14`. Worker
  `451112eb-be04-0bed-74cd-9b468861663e`.

## Live release mismatch

The live Worker remains on baseline `30aaa0a9-baa4-49e7-90b8-0b5161377b04`.
The deployment check failed for Worker release `25b3365f-4d08-a806-65b0-cc8afa7d37df`
at Git commit `247a27877b2a499f7bfa341f05e37410f5778952`.
Live `/telemetry` returned 404 on GET. OPTIONS 204 alone proves no intake.
The endpoint is pending live deployment. No live POST, routing repair,
push or deployment. Remote secret scopes and real issue delivery are unverified.
The last live health response was ready with matching body and header.
Live Pages matched target `fcd82521-f4b4-4b12-d65a-eb2fbd7a3b3e`.
Recomputed both historical release pairs from their Git trees.

## Open risks

CONFLICT (no-touch): app/ui.tsx/Landing owned by Batch 3; skipping.

- Physical Safari testing is pending. Join room omits the emblem by design.
  Validate full scale on Pick your pup after returning. See NEXT_BATCH.md.
- Coarse event groups may combine distinct causes. An interrupted issue
  reservation needs manual review. A stranded room still fails closed.
- Prior art rights, older reachable assets, deferred advisories and Actions
  Node 20 warnings remain open. The input Git pack was 5.36 MiB.
  No history rewrite. Stop before Batch 5.
