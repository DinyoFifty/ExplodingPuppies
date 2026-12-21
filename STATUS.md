# Batch 3 status

DinyoFifty/ExplodingPuppies on local `main`. No push or deployment.
The handoff commit follows the implementation merge. Print the current tip separately.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Target `247a27877b2a499f7bfa341f05e37410f5778952`
- Batch 0 bootstrap `2fb703db99847b7fb822d21a19547d962b7dd267`
- Batch 1 start `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Deployment fix `665175fb233f6473dc3a3ab1ba126686b14f3f33`
- Seat recovery `f60f5611c7eaf3704f42e1b710c67fc367bee729`
- Batch 1 merge `f64ce78b32ad56fd714777c62deb0a820d8c0e4d`
- Batch 1 handoff and Batch 2 start `2dfa3470c2cec5de99dd092ec7cc93ffcabb878b`
- Batch 2 implementation `664ca71e1d9ecfd7018b8c89facd23e46364d265`
- Batch 2 merge `3c57f0cf5a0d3ae0f52e708179f9ac2b671188af`
- Batch 2 handoff and Batch 3 start `f278b1deb912ae7c1cf12600b6bb6729f72d61ee`
- Batch 3 implementation `88f680d0e4d6ca3180dbe51551f8aa2d8b5c041e`
- Batch 3 merge `78445430e5c34528ba1a5f5189e6520bea6c9f0d`

## Built

- Merged `batch-3-card-art` into local `main`. Registry and rules stayed
  unchanged. [CARD_ART.md](CARD_ART.md) maps all 45 IDs to the supplied sheet.
  Across settings, 41 enter deals. Two start on the mat, one is a face-up
  state and one is a compatibility ID. Only Shuffle NOW is in the registry.
  Attack of the Dead uses the second scene in the deck guide.
- `app/artwork.ts`, `app/ui.tsx`, `app/play.tsx` and `app/globals.css` use
  46 lossless scene crops and three backs. Live titles and badges preserve
  multipliers. Modal artwork has reserved space and offline fallbacks. All
  steal and duel slots share a renderer. Hidden options stay anonymous.
  Pick your pup keeps the emblem. Join room omits it per the later request.
- Rewrote Help and README rules. Added provenance and IP notes, Lucide notices
  and checks for reviewed hashes, missing and orphan files, marks, slot
  contrast, hidden choices and logo placement.

## Verified

- TypeScript, lint, 265/265 app tests, 1/1 local Worker integration, Pages
  build and release check, Worker dry run and whitespace passed. Pages used
  the placeholder origin `https://batch3.invalid` for a local build only.
  Pages `e8fd0924-a055-16d9-9129-139e368c5823`.
  Worker `7cadf284-0328-057c-72b1-99dd5f522522`.
- All 49 exports match the source RGB crops. All 54 fingerprinted files
  matched the built site. Compared 42 applicable or requested reference
  entries, including regular Shuffle. Recovered timed-out previews via their
  linked artwork. Audited both public branches, 58 reachable commits and
  54 historical public blobs. GitHub returned zero PRs across states.
- Local Chromium fixtures passed at 320, 375, 393, 667 and 1024 px. Tested
  reveal, reorder, contribution, placement, steal, duel, Dig Deeper and
  entry views. Exercised 5, 8 and 13 slots, marked and God Dog options,
  choices and image failure/recovery. Static rendering also covers 1, 10
  and 21 slots. Fixed Clairvoyance NOW overflow and checked every integer
  card width from 45 to 190 px. Web Audio produced a nonzero sample after
  a tap. All 45 play cues resolve to finite, audible-range pitches.

## Open risks

- Uploaded art and the legacy title and avatar files lack independent
  rights verification. Check the name, emblem and similar Zombie Defuse
  composition before redistribution. Small source crops can soften at scale.
- The pre-batch Git pack was 3.47 MiB. Earlier art remains reachable.
  No history rewrite or live check.
- Physical iPhone playback, actual Wi-Fi to 5G, Private toolbar and BFCache
  remain unverified. The home emblem may extend behind the nav
  with a very short keyboard viewport.
- Local only. The live Pages/Worker split and prior deferred advisories
  and Actions Node 20 warnings remain open. Proxy configuration warnings
  appeared locally. Earlier evidence is in STATUS.md at each batch tip.
- No frozen sibling conflicts. Worker deploy verifier, HUD stepper layout,
  telemetry sinks, build configuration, workflows and lockfile stayed
  unchanged. Stop before Batch 4.
