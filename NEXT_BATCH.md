# Next batch

Batch 0 ends with the documentation handoff on `DinyoFifty/ExplodingPuppies`, branch `main`.
Do not start Batch 1 without its own prompt.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Pre-bootstrap target `247a27877b2a499f7bfa341f05e37410f5778952`
- Batch 0 bootstrap `2fb703db99847b7fb822d21a19547d962b7dd267`

## Before editing or testing

1. Follow the turn 1 block in AGENTS.md even for a short bug report. Print the
   live branch tip. The bootstrap SHA identifies the rules commit only.
   Use 80 lines or 4,096 bytes per read, 2,048 bytes per redacted log and
   300 tokens per diff-only reply. Never dump full files.
2. Report any prompt and handoff conflict in one line. Stop on missing required
   anchors, ambiguous scope or a UI, audio, sync or layout bug without a pointer.
3. Keep the Batch 0 exclusions until explicitly scoped in a later prompt. These
   cover application logic, Durable Objects, card assets, HUD stepper, deploy
   scripts, Worker deploy verifier and telemetry sinks.
4. Use the references in AGENTS.md. Do not rescan token-optimization in Batches 1-4.
   Plan risky changes first. Check shared variants once within scope.
5. Skip frozen siblings. Emit the exact AGENTS.md conflict line and append it
   under Open risks in both handoffs. Use Quick Verification once. Separate
   Built from Verified and record failed or skipped checks.

## Open risks

No sibling conflicts carried forward. Batch 1 ownership and acceptance checks
await the next prompt.
