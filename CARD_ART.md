# Card inventory and artwork review

Use `game/model.ts` for names and quantities, `game/engine.ts` for visibility
and `app/artwork.ts` for printed faces and backs. The owner supplied the
46 fronts and two backs in `Exploding-Puppies-Complete-46.zip` and requested
publication in this game. The archive and reference photos stay outside Git.
This inventory records the source of the artwork, without verifying rights.

## What can appear

There are 45 registered IDs. A five-seat deal with all packs, revivals and the
optional curse has 41 distinct deck IDs. The two mat cards, the face-up state
and a compatibility ID account for the rest. Smaller rooms and switches change
the pool. The row and column numbers below refer to the earlier inventory.

The 45 game keys use 44 base faces. The face-up key `up` displays the same
`implode.webp` as the first draw, with an orientation marker. The three
Exploding Puppy prints are `boom.webp` (lab), `boom-house.webp` and
`boom-car.webp`. A match selects its starting scene. Repeated hazards in
a future preview cycle through the other scenes and keep them while moving
rows. These are cosmetic variants. They do not encode hidden card IDs.

| Row.column | Pool or family | ID | Name | Availability or shared use |
| --- | --- | --- | --- | --- |
| 1.1 | Base / Zombie | `boom` | Exploding Puppy | Shared hazard count across Base, Imploding and Streaking |
| 1.2 | Base / Zombie | `defuse` | Defuse | Compatibility ID only, outside new deals |
| 1.3 | Base / Zombie | `zombie` | Zombie Defuse | Same ID and scene when revivals are off, labeled Defuse |
| 1.4 | Base / Zombie | `attack` | Attack (2×) |  |
| 1.5 | Base / Zombie | `haunt` | Attack of the Dead | Requires revival and 3+ players |
| 1.7 | Base / Zombie | `skip` | Skip |  |
| 2.1 | Base / Zombie | `super` | Super Skip | Base and Streaking share this ID |
| 2.2 | Base / Zombie | `nope` | Nope |  |
| 2.3 | Base / Zombie | `now` | Shuffle NOW | Only shuffle action |
| 2.4 | Base / Zombie | `favor` | Favor |  |
| 2.5 | Base / Zombie | `see` | See the Future (3×) |  |
| 2.6 | Base / Zombie | `dig` | Dig Deeper | Barking can reduce the copy count |
| 2.7 | Base / Zombie | `clone` | Clone |  |
| 3.1 | Base / Zombie | `feed` | Feed the Dead NOW | Requires revival and 3+ players |
| 3.2 | Base / Zombie | `grave` | Grave Robber | Requires revival and 3+ players |
| 3.3 | Base / Zombie | `watch` | Clairvoyance NOW |  |
| 3.4 | Base / Zombie | `dog4` | Dog-O-Lantern | Printed as Pup-kin |
| 3.5 | Base / Zombie | `dog5` | Franken Dog |  |
| 3.6 | Base / Zombie | `dog6` | Electro Dog |  |
| 3.7 | Base / Zombie | `dog7` | Vampire Dog |  |
| 4.1 | Imploding | `implode` | Imploding Puppy | The face-down state |
| 4.2 | Imploding | `up` | Imploding Puppy ↑ | Face-up state of implode, never a second copy |
| 4.3 | Imploding | `self` | Targeted Attack (2×) |  |
| 4.4 | Imploding | `alter` | Alter the Future (3×) | Count depends on Barking too |
| 4.5 | Imploding | `reverse` | Reverse |  |
| 4.6 | Imploding | `bottom` | Draw from the Bottom |  |
| 4.7 | Imploding | `feral` | Feral Dog |  |
| 5.1 | Streaking | `streak` | Streaking Puppy |  |
| 5.2 | Streaking | `see5` | See the Future (5×) |  |
| 5.3 | Streaking | `alter5` | Alter the Future (5×) |  |
| 5.4 | Streaking | `swap` | Swap Top and Bottom |  |
| 5.5 | Streaking | `garbage` | Garbage Collection |  |
| 5.6 | Streaking | `mark` | Mark | Barking can reduce the copy count |
| 5.7 | Streaking | `curse` | Curse of the Dog Butt | Separate optional switch, off by default |
| 6.1 | Barking | `bark` | Barking Puppy |  |
| 6.2 | Barking | `tower` | Tower of Power |  |
| 6.3 | Barking | `personal` | Personal Attack (3×) |  |
| 6.4 | Barking | `share` | Share the Future (3×) |  |
| 6.5 | Barking | `alterNow` | Alter the Future NOW (3×) |  |
| 6.6 | Barking | `potluck` | Potluck |  |
| 6.7 | Barking | `take` | I’ll Take That | Barking in this game |
| 7.1 | Good vs Evil | `arm` | Armageddon |  |
| 7.2 | Good vs Evil | `god` | God Dog | Starts on the mat |
| 7.3 | Good vs Evil | `devil` | Devil Dog | Starts on the mat |
| 7.4 | Good vs Evil | `heck` | Raising Heck | Shares draw slots with Draw from the Bottom |

The original request mentioned regular Shuffle. There is no separate ID, art
slot or enabled deal for it. The only shuffle card is `now`. Shuffle events in
other effects do not add a card. Catomic Bomb, Bury and Reveal the Future have
no active entries and no assets here. Turning off revivals displays
the regular Defuse illustration and name for `zombie` without changing the deal.

## Web exports and visibility

ImageMagick exported 500 × 700 WebP images at quality 89, method 6, with
metadata stripped. Attack and Zombie Defuse had their outer black padding
trimmed before scaling. Preserve all 48 distinct images in the hash list.
The guide and game use the same prints. Small hand and discard cards add a
readable caption. The image retry and offline recovery paths remain shared.

`public/backs/deck.webp` covers the hidden draw pile, cursed hands and hidden
steal slots. `public/backs/duel.webp` is the identical flame back for both
mat cards and both blind duel options. A steal picker identifies God Dog
only when supplied by the server. A public mark shows its face and label.
The player's own visible hand and authorized future prompts use fronts.

## Historical Batch 3 public repository audit

- Checked all 58 commits reachable before Batch 3, including the local batch
  branches. GitHub listed `main` at `940019ddf2cbb83e532c531cb0509916f7bfa293`
  and `deploy/cloudflare-accdc15a` at `57ba0159699f08f99b41ed86b28887a4e8d658db`.
  Both tips are ancestors. All-state PR search returned zero results. There
  were no local tags. This does not cover deleted refs, forks or private copies.
- No tracked root `assets/` tree or external media store was found. The 54
  historical public blobs include 49 WebP versions, the favicon, two fonts
  and their notices. Visual review covered the earlier card set, the replaced
  image for Franken Dog, both avatar sheets and the title art. The original
  title and avatar art date to `4b617c3`. Their upstream rights are unverified.
  No claim of official affiliation was found in the checked copy. Help and
  README now describe the project as independent.
- Historical size is separate from current delivery. The pre-batch pack was
  3.47 MiB. Historical public blobs totaled 3,067,365 bytes. The largest was
  the 407,874-byte title. Older art remains in Git history. No refs were rewritten.
- The Lilita and Nunito OFL notices stay in `public/fonts`. The published
  Lucide ISC and MIT notices in `public/licenses/lucide.txt` come from the
  installed package. The Vite plugin and vendored shadcn notices remain in
  place. No overall repository license or independent chain of title for
  the artwork was found. These notices cover their respective components.
- `app/effects.tsx` maps public cues to pitches. `app/audio.ts` uses Web Audio
  oscillators and gain envelopes and builds the short PCM fallback locally.
  No prerecorded sound files were found. The local browser check sampled a
  nonzero signal after a tap. Device audio routing remains unverified.

## Before public distribution

The visual comparison covered a representative illustration for each of 42
[reference catalogue](https://explodi.ng/) entries, including both Shuffle
listings. The matching families share a reference category. This review did
not compare every printing or separately establish ownership. Only the
supplied puppy scenes appear in the new assets.

The EXPLODING PUPPIES title graphic remains on Pick your pup. Join room no
longer shows it. The title, similar category of game, expansion names and
emblem could create confusion about source or sponsorship. The graphic
and the illustrations carry separate copyright questions. In particular,
the supplied Zombie Defuse branch, purple ground and upright bones closely
resemble the reference composition. A disclaimer or a changed animal alone
does not establish permission. Confirm rights to the uploaded art, earlier
avatar and logo files and review the name and composition with counsel
before redistributing. This is a technical inventory, not clearance.

See the [U.S. Copyright Office on games](https://www.copyright.gov/register/tx-games.html)
and the [USPTO on likelihood of confusion](https://www.uspto.gov/trademarks/search/likelihood-confusion).

Run `node --test tests/artwork.mjs tests/board-ui.mjs tests/profile-ui.mjs`.
The checks compare the registry, paths, file set, image dimensions, reviewed
SHA-256 hashes, visible wording, slot contrast, privacy and logo placement.
Hashes detect changed binaries. They cannot detect infringement. Inspect any
new art, record its source and permissions here and update only the reviewed
entries in `tests/card-art.sha256`. The text check excludes this audit and
test patterns so reference URLs can be documented outside the game.
