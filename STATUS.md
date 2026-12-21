# Batch 1 status

DinyoFifty/ExplodingPuppies on local `main`. No push or live deployment.

- Baseline `d51a287d5099f4a9e5ce5583d704aceb73fac874`
- Target `247a27877b2a499f7bfa341f05e37410f5778952`
- Batch 0 bootstrap `2fb703db99847b7fb822d21a19547d962b7dd267`
- Pre-edit main `940019ddf2cbb83e532c531cb0509916f7bfa293`
- Deployment fix `665175fb233f6473dc3a3ab1ba126686b14f3f33`
- Seat recovery `f60f5611c7eaf3704f42e1b710c67fc367bee729`
- Batch 1 merge `f64ce78b32ad56fd714777c62deb0a820d8c0e4d`

## Built

- Scoped Satori's fflate override to 0.7.5 without an exact-version selector.
  npm regeneration produced the identical lockfile. The inline verifier checks
  uncached health, CORS, readiness and the release fingerprint. Its last
  failure reports expected and served IDs, status, selected headers and a
  redacted preview. Cloudflare Git integration remains the only deployer.
- Kept protocol 1. The client accepts legacy responses, ignores additional
  fields, distinguishes incompatible protocols from a rolling Worker release
  and keeps the room URL for a reload. Pages and Worker IDs are independent.
- Stored room, player, resume token and lease per seat. Only an active match
  can restore from the bare URL. Save keeps the seat. Leave and round end
  invalidate credentials. The README covers Private Browsing and Watch game.
- Reused the serialized room command and database version check. A claim
  cancels absence and temporary bot coverage before a timer can advance.
  A voluntary departure remains final for that round. A new socket binds
  to one guest, role and lease and starts with a full snapshot. Wake events
  refresh the seat even if Safari sent no earlier hide or offline event.

## Verified

- [Cloudflare check](https://github.com/DinyoFifty/ExplodingPuppies/runs/156115143210)
  failed before Wrangler. Build e409ea04 ran Node 24.22.1 and npm 10.9.2.
  Reproduced EUSAGE on the target for missing fflate 0.7.3. The corrected
  clean install, dry run and Durable Object test passed on those versions.
- The production URL is workers.dev with no custom domains or zone routes.
  Plain and cache-busted health both returned 200, ready, no-store, valid
  Pages CORS and baseline Worker `30aaa0a9-baa4-49e7-90b8-0b5161377b04`.
  Expected target Worker `25b3365f-4d08-a806-65b0-cc8afa7d37df`.
  Live Pages matched the target `fcd82521-f4b4-4b12-d65a-eb2fbd7a3b3e`.
- Node 24.24.0 and npm 11.21.3 passed clean install, lint, tsc, 254/254
  tests, Pages build and release check, Worker dry run and 1/1 Miniflare
  integration test. Verifier tests simulate network and clock responses.
  Batch 1 Worker `76c8e7cd-7e99-df0a-dd67-c6638a8d350d`.
  Batch 1 Pages `c1a92b26-6508-3030-31e4-7eb2e59b9c55`.
- Reviewed the 2KS538A and JJWB96E clips. A temporary React/jsdom harness
  against local Workers recovered the hand after two failed reads, online,
  pageshow and visibilitychange. The baseline worked via invite. Batch 1
  also recovered a bare reload with missing profile pointers, coalesced a
  return from hidden and offered only spectating after storage was cleared.
  The 92ANBGC case used the supplied description.
- In a disposable clone, reverting the seat commit reproduced the deployment
  fix tree exactly. The full rollback restored both baseline fingerprints.

## No-touch scope

Card art, HUD stepper layout and telemetry sinks stayed untouched. Reuse
Batch 0's references in AGENTS.md without another topic scan.

## Open risks

No frozen sibling conflicts. No live release, physical iPhone handoff or
live room replay. The deployment split remains until separately authorized.
The existing one high and four moderate findings in DEFERRED_ADVISORIES.md
and Node 20 warnings for checkout@v4 and setup-node@v4 remain separate work.
