# Batch 5 handoff

Batch 4 finished locally on `main` in `DinyoFifty/ExplodingPuppies`.
Stop here. Batch 5 needs a separate request. No live action is authorized.
Use the Batch 4 bundle. GitHub main still ends at Batch 0.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Target Git commit `247a27877b2a499f7bfa341f05e37410f5778952`
- Last checked GitHub main `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Batch 3 merge `78445430e5c34528ba1a5f5189e6520bea6c9f0d`
- Batch 3 handoff and Batch 4 start `a577ce6f9693d48e110f8c56c8b9258f3660e20b`
- Batch 4 implementation `907d69a58cc403f329b35edeabc6df505b0aaf0c`
- Batch 4 merge `65ddc70411cb49d0cf9432acc7a843e3b8bfb2bc`

The documentation commit immediately follows the merge. On the supplied
bundle, `git rev-parse main` gives that full SHA and `git rev-parse main^1`
must match the Batch 4 merge. Print the active tip separately.

## Built

Opt-in telemetry, version stamps, 15 safe breadcrumbs, bounded warnings,
durable deduplication, GitHub issue intake and a local preflight. Defaults
are off. Keep Pages and Worker releases independent. See TELEMETRY.md for
limits, hibernation risks, token scope, switches and local commands.

## Verified locally

TypeScript, lint, 275/275 app and 3/3 Worker tests passed. Both Pages modes,
release checks, Worker dry run, whitespace and seven offline checks passed.
Zero known credential patterns in 206 text files. Synthetic errors across
a restart produced one mock issue. The local limit returned 429. A lost
alarm warned once without changing game behavior. STATUS.md has local IDs.

## Live release mismatch

The live Worker remains on baseline `30aaa0a9-baa4-49e7-90b8-0b5161377b04`.
The deployment check failed for Worker release `25b3365f-4d08-a806-65b0-cc8afa7d37df`
at Git commit `247a27877b2a499f7bfa341f05e37410f5778952`.
Live `/telemetry` returned 404 on GET. OPTIONS 204 alone proves no intake.
The endpoint is pending live deployment. No live POST, routing repair,
push or deployment. Remote secret scopes and real issue delivery are unverified.

## Physical iPhone Safari checklist, pending

1. Open the bookmark. Confirm the full-size emblem on Pick your pup.
   Quit and reopen Safari. Check the same scale and toolbar clearance.
2. Open Join room, focus and dismiss the keyboard, then go back. Check the
   emblem returns at full size without a jump. Batch 3 hides it on Join room.
   Repeat with Safari reopened on that screen. Record any mismatch.
3. Use the privately supplied reconnect code in the original Safari profile
   if the room is active. Switch Wi-Fi to cellular, background the browser,
   reopen and confirm the same seat, hand, host, bot speed and reaction time.
   An expired code must give an explicit choice. Never create a substitute.
4. With sound on, check the first tap, draw, play and reaction cues before
   and after reopen. Test mute, unmute and a second reconnect for doubles.
   Check Private mode separately. Without credentials, expect watch only.
   Exclude contact and AutoFill strips from every capture.

## Before future work

- Follow AGENTS.md preflight before edits or tests. Keep redacted output
  caps, cross-batch boundaries and the one-line conflict rule.
- No auto-fix or auto-merge work was done. No live issues were created.
- For an authorized local rollback on a clean branch, use
  `git revert -m 1 65ddc70411cb49d0cf9432acc7a843e3b8bfb2bc`, then
  refresh handoffs and rerun checks. Never rewrite history.

## Open risks

CONFLICT (no-touch): app/ui.tsx/Landing owned by Batch 3; skipping.

Confirm intended emblem visibility before changing layout. Keep unresolved
art rights, old reachable assets, deferred advisories, Actions Node 20
warnings and the release mismatch open. Review ambiguous issue deliveries
manually by fingerprint. Do not reset durable state or infer production
readiness from the local smoke test.
