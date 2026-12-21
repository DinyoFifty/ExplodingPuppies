# Next batch

Batch 1 ends on local `main` in `DinyoFifty/ExplodingPuppies`.
Stop here. Batch 2 needs its own scope. No live push or deployment.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Pre-bootstrap target `247a27877b2a499f7bfa341f05e37410f5778952`
- Batch 0 bootstrap `2fb703db99847b7fb822d21a19547d962b7dd267`
- Batch 1 start `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Batch 1 merge `f64ce78b32ad56fd714777c62deb0a820d8c0e4d`

## Built

Deployment verification, npm 10 compatibility, protocol and release handling,
seat persistence, serialized reclaim, socket binding, Safari wake recovery and
read-only spectating. The merge SHA identifies the implementation. The
following documentation commit records it. Print the live tip separately.

## Verified

See STATUS.md for the build evidence and fingerprints. The target failed
Cloudflare installation before deployment. Both npm versions now install.
254/254 application tests, 1/1 Worker test, lint, types, Pages release check
and Worker dry run passed. Simulated lifecycle events passed against local
Batch 1 and baseline Workers. Both rollback paths were checked in a disposable
clone. Production and physical Safari remain unverified for Batch 1.

## Recovery options

- If seat reclaim misbehaves, revert only
  `f60f5611c7eaf3704f42e1b710c67fc367bee729` with `git revert`.
  This keeps the installer and verifier fix. No database migration is needed.
- For a full rollback, start a clean branch from the release to undo. Restore
  `app`, `game`, `worker`, `tests`, `vite.pages.ts`, `package.json` and
  `package-lock.json` from the baseline above in one new commit. Preserve
  Durable Object bindings, stored rooms, migrations and the improved verifier.
  Rerun clean install, tests, builds and Worker checks. Verify baseline Pages
  `979409be-fa60-189c-77a3-d747bfd462ba` and Worker
  `30aaa0a9-baa4-49e7-90b8-0b5161377b04` before any authorized rollout.
- A verifier rerun alone cannot deploy a build. After a separately authorized
  release, compare each live endpoint with its own fingerprint. Check a
  fresh test room on iPhone for Wi-Fi to cellular, force-close, same-profile
  reload, a second tab and a private session with no credentials.

## Before editing or testing

1. Follow the turn 1 block in AGENTS.md even for a short bug report. Print the
   live branch tip. The bootstrap SHA identifies the rules commit only.
   Use 80 lines or 4,096 bytes per read, 2,048 bytes per redacted log and
   300 tokens per diff-only reply. Never dump full files.
2. Report any prompt and handoff conflict in one line. Stop on missing required
   anchors, ambiguous scope or a UI, audio, sync or layout bug without a pointer.
3. Batch 1 excluded card art, HUD stepper layout and telemetry sinks. Follow
   the next prompt's ownership boundaries. No later work is authorized here.
4. Use the references in AGENTS.md. Do not rescan token-optimization in Batches 1-4.
   Plan risky changes first. Check shared variants once within scope.
5. Skip frozen siblings. Emit the exact AGENTS.md conflict line and append it
   under Open risks in both handoffs. Use Quick Verification once. Separate
   Built from Verified and record failed or skipped checks.

## Open risks

No sibling conflicts carried forward. A fresh private session without its
credentials can watch only. The live split, deferred advisories and Actions
Node 20 warnings remain open. No Batch 2 changes.
