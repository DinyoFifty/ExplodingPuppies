# Next batch

Batch 3 ends on local `main` in `DinyoFifty/ExplodingPuppies`.
Stop here. Batch 4 needs a separate request. No push or deployment.
The handoff commit follows the merge below. Print the current tip separately.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Pre-bootstrap target `247a27877b2a499f7bfa341f05e37410f5778952`
- Batch 0 bootstrap `2fb703db99847b7fb822d21a19547d962b7dd267`
- Batch 1 start `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Batch 1 merge `f64ce78b32ad56fd714777c62deb0a820d8c0e4d`
- Batch 1 handoff and Batch 2 start `2dfa3470c2cec5de99dd092ec7cc93ffcabb878b`
- Batch 2 implementation `664ca71e1d9ecfd7018b8c89facd23e46364d265`
- Batch 2 merge `3c57f0cf5a0d3ae0f52e708179f9ac2b671188af`
- Batch 2 handoff and Batch 3 start `f278b1deb912ae7c1cf12600b6bb6729f72d61ee`
- Batch 3 implementation `88f680d0e4d6ca3180dbe51551f8aa2d8b5c041e`
- Batch 3 merge `78445430e5c34528ba1a5f5189e6520bea6c9f0d`

## Built

Batch 3 replaced card scenes and three backs with supplied artwork, kept
the registered names and rules, updated the shared slot and modal layouts,
and removed the Join room emblem while retaining Pick your pup. Help and
README use new wording. See [CARD_ART.md](CARD_ART.md) for ID mapping,
rights concerns, file hashes and audit scope. The registry only deals
Shuffle NOW. The two Attack of the Dead pictures share one action.

## Verified

Local TypeScript, lint, 265/265 app tests, 1/1 Worker integration, Pages
build with a placeholder backend and release check, Worker dry run and
whitespace passed. STATUS.md records fingerprints and browser coverage.
Verified 49 source regions, 54 built asset hashes, five viewport sizes,
card widths from 45 to 190 px, picker counts through 21 and Web Audio.
No production deployment or physical iPhone test.

## Recovery options

- On a clean branch, revert the implementation merge with
  `git revert -m 1 78445430e5c34528ba1a5f5189e6520bea6c9f0d`, then review both
  handoffs and rerun checks. That preserves Batch 2 and history.
- The Batch 2 handoff above contains the previous recovery instructions.
  Keep verification and deployment separate. Compare each target against
  its own fingerprint after an authorized release.

## Before editing or testing

1. Follow the turn 1 block in AGENTS.md even for a short bug report. Print the
   live branch tip. The bootstrap SHA identifies the rules commit only.
   Use 80 lines or 4,096 bytes per read, 2,048 bytes per redacted log and
   300 tokens per diff-only reply. Never dump full files.
2. Report any prompt and handoff conflict in one line. Stop on missing required
   anchors, ambiguous scope or a UI, audio, sync or layout bug without a pointer.
3. Batch 3 excluded the Worker deploy verifier, HUD stepper layout and telemetry sinks.
   Follow the next prompt’s ownership boundaries. No later work is authorized here.
4. Use the references in AGENTS.md. Do not rescan token-optimization in Batches 1-4.
   Plan risky changes first. Check shared variants once within scope.
5. Skip frozen siblings. Emit the exact AGENTS.md conflict line and append it
   under Open risks in both handoffs. Use Quick Verification once. Separate
   Built from Verified and record failed or skipped checks.

## Open risks

Check publication rights for the three uploads, legacy title and avatars.
Review potential confusion around the home emblem and the similarity of
Zombie Defuse to the reference. Sheet resolution limits enlarged detail.
Historical assets remain reachable. No frozen sibling conflicts.

Keep the deployment split, deferred advisories
and Actions Node 20 warnings open. A fresh private session without credentials
can only watch. On a physical iPhone, check form entry and one-tap
audio, Private toolbar clearance, keyboard, background restore and a real
Wi-Fi to cellular change. Confirm the 1400 ms Fast pace feels readable.
