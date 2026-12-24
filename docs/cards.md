# Card inventory and artwork review

Use `game/model.ts` for names and quantities, `game/engine.ts` for visibility
and `app/artwork.ts` for printed faces and backs.
The project owner supplied 46 fronts and two backs. Seven additional fronts use
original dog illustrations generated from the owner’s directions and references.
See the [copyright notice](../LICENSE) for the scope of use.

## What can appear

There are 52 registered IDs. A five-seat deal with all packs, revivals, the
optional curse and all seven Extra Puppies has 48 distinct deck IDs.
The two mat cards, the face-up state and a compatibility ID account for the
rest. Smaller rooms and switches change the pool. The row and column numbers
below refer to the earlier inventory.

The 52 game keys use 51 base faces. The face-up key `up` displays the same
`implode.webp` as the first draw, with an orientation marker. The three
Exploding Puppy prints are `boom.webp` (lab), `boom-house.webp` and
`boom-car.webp`. A match selects its starting scene. Repeated hazards in
a future preview cycle through the other scenes and keep them while moving
rows. These are cosmetic variants. They do not encode hidden card IDs.

Extra Puppies ranges show copies of each selected card in new deals. See
[Extra Puppies quantities by player count](rules.md#extra-puppies) for the
full table and how older saved rounds differ.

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
| 3.4 | Base / Zombie | `dog4` | Pup-Kin |  |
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
| Extra | Extra Puppies | `reverse2` | Reverse (2×) | 1 to 2 |
| Extra | Extra Puppies | `takeOver` | I’ll Take It From Here | 1 |
| Extra | Extra Puppies | `archaeology` | Amateur Archaeology | 1 to 2 |
| Extra | Extra Puppies | `flip4` | Flip 4 | 1 to 2 |
| Extra | Extra Puppies | `hipBat` | Hip Bat | 1 to 2 |
| Extra | Extra Puppies | `plusPlus` | Plus Plus | 1 to 2 |
| Extra | Extra Puppies | `twins` | [Twins](rules.md#twins) | 0 to 3 |

Shuffle NOW (`now`) is the only shuffle card. Other effects can also shuffle the deck. Catomic Bomb, Bury and Reveal the Future have
no active entries and no assets here. Turning off revivals displays
the regular Defuse illustration and name for `zombie` without changing the deal.

## Web exports and visibility

The Extra Puppies switch uses `public/setup/extra-puppies.webp` only in the lobby. This cover has no game key and stays outside the 53 fronts, two backs and card guide.

ImageMagick exported the original 500 × 700 WebP images at quality 89, method 6, with
metadata stripped. Attack and Zombie Defuse had their outer black padding
trimmed before scaling. The seven new 500 × 700 WebP fronts use quality 88.
They follow Potluck’s frame, emblem and margins. The title starts at about
(128, 49) and the illustration panel at (45, 153). Keep all 55 card images in the hash list.
The Twins front uses an original conjoined-puppy illustration with the reference title and emblem. Hidden Twins use the regular blue back.
The guide and game use the same prints. Small hand and discard cards add a
readable caption. The image retry and offline recovery paths remain shared.

`public/backs/deck.webp` covers the hidden draw pile, cursed hands and hidden
steal slots. `public/backs/duel.webp` is the identical flame back for both
mat cards and both blind duel options. A steal picker identifies God Dog
only when supplied by the server. A public mark shows its face and label.
The player's own visible hand, authorized future prompts, public face-up draw cards and the Archaeology picker use fronts.

## Card animation

The original print stays in place while the scene loads. The 53 face
animations and the shared duel back in `app/motion/` use the approved card
art, including the latest Zombie Defuse with a stationary branch. Each file
is silent H.264 at 320 × 448, with its metadata before the video data.
The regular back uses a diagonal CSS reflection and needs no extra file.

`app/card-motion.ts` selects the clip from the visible print. It waits for
input to settle and for at least half the card to be visible. The touch
board plays one scene at a time. Desktop and open dialogs can play two.
The scheduler gives priority to inspected cards and cycles through the
visible hand. Scrolling pauses playback. Badges, moving deal copies and
drag copies use static art. A missing clip or blocked playback cannot hide the print.

In Home Settings, Visual Effects is the synced master. Card Animation controls
scenes, the deck reflection and card movement. UI Animation controls button
effects, switches, counters and other interface motion. Each guest's browser
remembers both choices separately, defaulting to on. Turning off the master
or requesting reduced motion keeps the original artwork and suppresses both
kinds of motion without changing the saved choices.

To replace a scene, keep the print's filename stem, use MP4 fast start,
and check the size budget in `tests/artwork.mjs`. Check the first paint,
hand rotation, inspection, drag, scroll, reduced motion and both duel
positions on mobile and desktop. Home should load no animation files.

## Sources and permissions

The phone logo in `public/puppies-small.webp` is a 544-pixel copy of `public/puppies.webp`. The original title and avatar art first appeared in `4b617c3`. The project owner confirmed permission to publish the artwork in this game. That confirmation does not establish redistribution rights for other projects. The Zombie Defuse illustration shares elements of its composition with the reference card. Verify permissions for any reuse with the relevant rights holders.

The [font licenses](../public/fonts/) cover Lilita and Nunito. The [Lucide notice](../public/licenses/lucide.txt) covers the icons. The effects in `app/table-sounds.mp3` and `app/menu-sounds.mp3` were generated with OpenAI Sound and edited for this game. The menu recording includes breed-inspired dog sounds and shorter edits of matching card effects. Keep the clip times in `app/sounds.ts` in sync with both recordings. The original interface and fallback tones come from `app/audio.ts`.

## Checking a change

Run `node --test tests/artwork.mjs tests/board-ui.mjs tests/profile-ui.mjs`. The tests check filenames, dimensions, image hashes, card visibility, contrast and logo placement. When replacing an image, record its source and permissions, then update the corresponding entry in [the checksum list](../tests/card-art.sha256).
