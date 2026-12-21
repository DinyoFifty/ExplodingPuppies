# After Batch 5 | DinyoFifty/ExplodingPuppies

The release passed on main. The documentation tip follows the audit.
Check main against origin/main and print the current full SHA before work.
The next task has no assigned scope.

- Original Batch 4 `086403017a070268393afe04bda87b8a97d9c63a`
- Replayed Batch 4 `2f31265be6e0d46000441426c505e72f4b3b3173`
- Worker source `a33fc4deecdd8fad6d859201358ae227d008b788`
- Pages source `823efc6d2399f08fe236251490142e8be2aab12c`
- Audit `457e6d6448e014f8efc20198f9d6cce00b0dba7a`

## Built

Published the Worker first, then restored normal Pages publishing. The
release tree is `30b4e6976353f88bd1e07263c869473d57fee93e`.
See [the audit](BATCH_5_AUDIT.md) for original and replayed commit pairs.
Use the replayed IDs on GitHub. Keep both workflows independent.

## Verified

- Live Worker `451112eb-be04-0bed-74cd-9b468861663e` passed health,
  protocol 1 and Pages CORS. The deployment failure at 25b3365f is historical.
- Live Pages `2000e0da-4c3e-e98e-a24a-5f9a0a9d0289` matched HTML,
  service worker and public assets. Its expected Worker matches production.
- Local redaction, limits, persistence, recovery and mock issue tests
  passed. The disabled telemetry response is expected. Remote secret scopes
  and actual issue delivery remain untested. Preserve independent switches.
  Do not retry an ambiguous issue reservation without checking its fingerprint.

## Physical iPhone Safari checks still pending

1. Start from the bookmark and reopen. Verify the full emblem on Pick your
   pup and no emblem on Join room. Focus and dismiss the keyboard, go back,
   then use Save & Exit. Check the fixed home screen, dots, toolbar clearance,
   nickname and no jumps. Repeat in Private mode and after Back/Forward.
2. In a fresh multi-human room, switch Wi-Fi to cellular, background Safari,
   force-close and reopen in the original profile. Check the same seat, hand,
   host, palette, bot speed and full human reaction time. Try a second tab.
   Without credentials expect watch only. An expired invite must offer a
   choice before creating a new room.
3. Test first-tap sound, draw, play, reactions, mute and unmute after two
   reconnects. Check for missing or doubled cues. Step speed both ways and
   check the 1,400 ms Fast pace, hand dragging, counters and HUD stability.
4. Check card art and special backs, modal scrolling, long choices, the
   reaction dock and a short landscape viewport. Record no contact, AutoFill,
   credentials, room identifiers or private hands in shared captures.

## Open risks

- Room idle windows are 2 h in lobby, 24 h in play and 48 h after a round.
  Alarms purge rooms. The directory retains results. Stats read the full
  history index despite limiting detailed reviews to 30 per group. Track
  response size and p95 for long-lived accounts. Per-room dismissal and
  resume keys can accumulate. Hand-order records are capped at 24.
- One high and four moderate dependency findings remain in
  [deferred advisories](DEFERRED_ADVISORIES.md). Prior Actions Node 20
  warnings need follow-up. The owner confirmed art publication rights.
  No independent clearance review was performed.
- The single earlier Landing skip remains documented at the Batch 4 tip.
  Join room intentionally omits the emblem. Keep existing history intact.

Before any new edits follow AGENTS.md and review STATUS.md. Avoid a Worker
rollback underneath this frontend. The old Worker ignores stepper commands.
