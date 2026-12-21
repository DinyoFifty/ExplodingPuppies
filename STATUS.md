# Batch 2 status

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

## Built

- `app/transport.ts` and `app/page.tsx` reject older revisions, steps and seat
  epochs even during reclaim. Equal steps cannot change the deal or setup.
  A confirmed rejoin releases abandoned actions and fences late replies.
  The lobby derives totals from accepted settings. Counts can rise or fall.
- `app/audio.ts` and the speaker track actual playback readiness separately
  from persisted mute. Foreground and gestures recover interrupted sound.
  Page hide suspends and clears cues. The mixer bounds gain, limits voices
  to 12 including fades, reuses gains and replaces stale output graphs.
- `app/ui.tsx`, `app/input.ts` and `app/globals.css` keep the emblem at one
  size across entry forms, reveal focused inputs inside the form and give
  immediate feedback without submitting on pointer down.
- `app/play.tsx`, `game/model.ts` and `game/engine.ts` group the room actions
  on the left and use a three-step control. Normal, Fast and Ultra use
  2100, 1400 and 100 ms move delays. Old middle values share Fast.
  Step-down cancels accelerated sampling. Human deadlines stay intact.
  Updated README and board, card, resilience and Durable Object tests.

## Verified

- TypeScript, ESLint, 259/259 application tests, Pages build and release
  check, Worker dry run and 1/1 Miniflare integration passed locally.
  Pages `62caa8d9-470a-c8ef-8665-4fac78765912`.
  Worker `7cadf284-0328-057c-72b1-99dd5f522522`.
- Real setup combinations produced 44, 31, 40 and 43. Tests rejected
  delayed revisions while allowing a newer 43. All 11 setup switches
  passed the same host, busy and saving checks as More settings.
- JJWB96E 0:00 to 0:26 had zero audio samples above silence. A simulated
  pending unlock reproduced zero starts on touch before the fix. Local
  Chromium with the Worker measured nonzero Web Audio after one tap and
  reconnection. Test doubles cover interruption, frozen clock and node caps.
- Chromium touch tests passed at 13 HUD widths from 320 to 1024 px,
  both limits, reduced motion, offline/online and delayed replies. Simulated
  visual viewports covered both fields, safe areas and page restoration.
  At 393 × 659 the emblem stayed 152 px wide on both forms.

## Open risks

- Physical iPhone playback, actual Wi-Fi to 5G, Private toolbar and BFCache
  remain unverified. The clip cannot identify the device-level cause.
  The upper emblem can extend behind the nav with a very short keyboard viewport.
- Local only. The live Pages/Worker split and prior deferred advisories
  and Actions Node 20 warnings remain open. Proxy configuration warnings
  appeared locally. Batch 1 evidence is in the start commit's STATUS.md.
- No frozen sibling conflicts. Card art, Worker deploy verifier, telemetry
  sinks, dependency files and workflows stayed unchanged. Stop before Batch 3.
