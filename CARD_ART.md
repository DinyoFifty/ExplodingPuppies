# Card inventory and artwork review

Batch 3 reviewed the game at `f278b1deb912ae7c1cf12600b6bb6729f72d61ee`.
Use `game/model.ts` for names and quantities, `game/engine.ts` for dealing and
visibility, and `app/artwork.ts` for paths. The site linked below has no runtime role.

## What can appear

There are 45 registered IDs. A five-seat deal with all packs, revivals and the
optional curse has 41 distinct deck IDs. The two mat cards, the face-up state
and a compatibility ID account for the rest. Smaller rooms and switches change
the pool. Neither extra copies nor the second illustration create another ID.

Positions below refer to the supplied sheet, from the top left. Each ID uses
`public/cards/<id>.webp`. In play, `haunt` uses the group at the doghouse.
The deck guide uses `haunt-guide.webp` from row 1, column 6 for the same action.
The four matching Dog types have separate IDs even though they play alike.
The three Alter cards, both See cards and both Attack multipliers follow the
game registry. In particular Personal Attack is 3×. No sheet captions, jokes
or bottom instructions were imported.

| Row.column | Pool or family | ID | Name | Availability or shared use |
| --- | --- | --- | --- | --- |
| 1.1 | Base / Zombie | `boom` | Exploding Puppy | Shared hazard count across Base, Imploding and Streaking |
| 1.2 | Base / Zombie | `defuse` | Defuse | Compatibility ID only, outside new deals |
| 1.3 | Base / Zombie | `zombie` | Zombie Defuse | Same ID and scene when revivals are off, labeled Defuse |
| 1.4 | Base / Zombie | `attack` | Attack (2×) |  |
| 1.5 | Base / Zombie | `haunt` | Attack of the Dead | Requires revival and 3+ players. Column 6 is the guide variant |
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
| 3.4 | Base / Zombie | `dog4` | Dog-O-Lantern |  |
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
no active entries and no assets here. Turning off revivals changes the label of
`zombie` to Defuse without swapping its illustration or dealing `defuse`.

## Image sources and reproduction

The owner supplied three JPEGs in the Batch 3 request for exact use. Source
fingerprints below identify the inputs without retaining their metadata or
the surrounding screenshot text. Coordinates are pixels from the upper left.

| Input | SHA-256 | Region |
| --- | --- | --- |
| Face sheet | `96691f441584c4abd6991e8de87608d19215846472ef5af570e5cfce24fac172` | Columns at x = 37, 155, 273, 390, 507, 625, 742. Rows at y = 82, 227, 372, 542, 711, 879, 1046. Each scene is 84 × 90 except the four final scenes at 84 × 68. |
| Deck | `a8a3767d46f24f63e5de20ff4ef2b477a9898d443660d88e6547771dc2d994d0` | Whole 864 × 1152 image |
| Special backs | `ac43ad3a50e4c1d2ac2cff61193f21f9c379e5ae72ca9afefd13397b77743af6` | God Dog at (54, 153) and Devil Dog at (598, 153), both 500 × 658 |

The three back files are `public/backs/{deck,god,devil}.webp`. ImageMagick
cropped and stripped the inputs and exported lossless WebP at quality 100.
Decoded RGB comparisons matched all 49 regions. The scenes and backgrounds
keep their original pixels, so enlarged thumbnails can look soft. No image
generation, tracing, recoloring, commercial card scans or site downloads went
into these exports. The interface adds a frame, a badge and a live title.

The neutral teal back covers unknown cards, including both choices in a blind
duel. The paired backs illustrate the duel mat and dealer prompt without
describing the deal. A steal picker displays special art only for an identity
already present in the server option. A revealed ordinary card shows an eye,
a text label and a thumbnail. Unknown positions use only the public label.
Missing images retry once, fall back inside the same box and can recover on
reconnect or return to the tab.

## Public repository audit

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
