# Exploding Puppies

A browser card game for 2 to 10 players with private rooms, bots and saved games.
This independent project has no publisher affiliation or endorsement.
See [card inventory, artwork sources and rights review](CARD_ART.md) before distributing assets.

[Game address](https://dinyofifty.github.io/ExplodingPuppies/) · [Repository](https://github.com/DinyoFifty/ExplodingPuppies)

## Hosting

GitHub Pages serves the client under `/ExplodingPuppies/`. Invitations use `/ExplodingPuppies/?room=CODE`. The service worker is scoped to this path. On a new origin, players start with fresh browser storage.

Cloudflare runs `worker/cloudflare.ts`. Each room code selects a SQLite GameRoom Durable Object. The PlayerDirectory object stores profiles, preferences, saved-room summaries and round reports. Wrangler creates both namespaces from the v1 migration. No separate database setup is required. The client uses HTTPS for actions and WSS for snapshots. Only the game server can read the room’s private data.

GitHub Pages and Cloudflare Workers publish independently from `main`. The Pages workflow builds the static client for frontend changes, checks its HTML, CSS and service worker, then publishes it. Set the Actions variable `VITE_BACKEND_URL` to the HTTPS Worker origin. A missing origin stops a CI build. A local static build without an origin shows an offline message. Use `npm run dev` for a local client and Worker.

Cloudflare’s Git integration deploys backend changes. The Worker workflow checks the deployed Worker’s health, CORS and release tag. Shared files can trigger both workflows. The Pages client uses API protocol 1. Its `game-build` meta tag and service worker identify the frontend release. The Worker reports its own release through `/health` and `X-Game-Build`. The two IDs can differ. Running `npm run build` locally builds Pages and performs a Wrangler dry run without publishing either target.

For local diagnostics, set `EP_DEBUG=1` when starting development or building a local Pages preview with `--mode development`. Phase, turn, visibility and audio transitions appear in the debug console. Release builds disable these logs.

[Deferred dependency advisories](DEFERRED_ADVISORIES.md) lists affected packages, runtime exposure and upgrade checks.

## Version 11

New deals scale duplicate cards by player count. With every expansion, Zombie rules and Curse on, the totals from two through ten seats are 45, 63, 85, 103, 123, 143, 163, 183 and 203. Four and five seats share the same card types and five Nopes. The four-seat deal has four Zombie Defuses. Each player starts with eight cards. Set aside six more when Tower of Power is in play. Quick game cuts the remaining safe pile before hazards go in. Existing deals keep their original counts.

The risk meter starts off. The host can use the minus and plus buttons in the header at any point during play, even after elimination. The three bars show Normal (2.1 seconds per bot move), Fast (1.4 seconds) and Ultra (0.1 seconds). Both old middle speeds resume at Fast. The speed stays set after a revival. Nope timers stay the same. When a human can play a NOW card, bots keep the normal 2.1-second gap before playing or drawing.

Each player gets a distinct breed. Drag on desktop or hold and drag on touch to reorder cards. A pair lets you pick a slot in that order. A triple lets you search the cards enabled for the deal. Feed the Dead NOW can target a dead player between actions. Clone needs your own turn even when copying NOW.

## Curse of the Dog Butt

The host can turn this option on before dealing. It starts off. Add one copy for 2 to 5 players or two copies for 6 to 10 without replacing other cards. Choose a living opponent who has no curse. Give them a chance to play Nope first.

While cursed, choose between drawing and playing a random card face down. The server resolves a legal play and discards a failed attempt. On another player’s turn, only a valid NOW play works. Guessing wrong during a Nope or Clairvoyance window costs a card. A blind Clone needs a legal discard. A blind God Dog gives you an action choice or automatically saves you during a search for a save.

A curse lasts through death and revival. The recipient of Feed the Dead gets hidden cards. Grave Robber picks a random contribution. Regain sight by drawing safely, surviving a blind save or returning a face-down Imploding Puppy face up. A player who draws it face up still dies.

The matching dog names are Dog-O-Lantern, Franken Dog, Electro Dog and Vampire Dog. Their existing card keys stay stable for saved games. Feral Dog is unchanged.

Run `npm run simulate -- --curse` for 704 additional simulations with the switch on.

## Round reports and playtesting

Open Round stats & feedback after a game or from My stats. Each player can save, change or remove one card rating per completed round. Other participants see the totals without player names. Your held and played cards stay private. The Trends tab separates solo play from games with at least two human seats. Filter by player count and Zombie mode. Review a sample of 20 to 30 multiplayer games before adjusting the deck.

The game measures human seats from elimination until revival or round end, skipping pauses and the final elimination. A new elimination after a revival counts as a new wait. Older rooms still score normally. Detailed reports start with rounds dealt after the upgrade.

Attack chains remain uncapped. Tap the chain for the full breakdown. Bots use private information from their own seat, forget positions when the pile is shuffled, and favor the longest waiting player when reviving. The default delay between bot decisions is 2.1 seconds.

Run `npm run downtime` to compare 600 simulated rounds per table size at 3, 5, 8 and 10 seats. The output counts turn changes, including waits that end without revival. Bot games cannot predict how long your friends take to play.

## Barking Puppies

New rooms have this expansion on by default. The host can change it in Game setup before the next round. Bots count toward the table size. With Full deck turned on, a two- or three-player table uses the five-player quantities.

| Players | Barking Puppy | Tower of Power | Personal Attack | Share the Future | Alter the Future NOW | Potluck |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 2 | 0 | 1 | 1 | 1 | 0 |
| 3 | 2 | 0 | 1 | 1 | 1 | 1 |
| 4 to 6 | 2 | 1 | 2 | 2 | 1 | 1 |
| 7 | 2 | 1 | 3 | 3 | 2 | 2 |
| 8 | 2 | 1 | 3 | 4 | 2 | 2 |
| 9 to 10 | 2 | 1 | 4 | 4 | 3 | 2 |

Combining Barking and Imploding sets the number of Alter the Future (3×) cards to the Personal Attack count. Set aside six cards for the Tower before dealing. If you hold both Barking Puppies, tap either one to pick a target. Shuffle NOW and Alter the Future NOW can wait in line while another move resolves.

## Good vs Evil and draw rules

With Good vs Evil enabled, Raising Heck lets you inspect the bottom card. Take it or send it to the top. You finish one turn either way. When Imploding Puppies is enabled, each copy replaces a Draw from the Bottom.

Barking Puppies adds I’ll Take That. Choose a living opponent before players respond with Nope. You get their next completed draw, even a hazard, a bottom draw or the second card from Dig Deeper. The Tower protects cards already in hand. A skip or a move from bottom to top leaves the claim in place. A player can have one claim against them. If either participant dies, the claim expires.

| Players | Raising Heck | I’ll Take That | Attack of the Dead with Zombie rules |
| --- | --- | --- | --- |
| 2 | 1 | 1 | 0 |
| 3 | 1 | 1 | 1 |
| 4 to 6 | 2 | 2 | 2 |
| 7 to 8 | 3 | 3 | 2 |
| 9 to 10 | 4 | 4 | 2 |

Full deck uses five-player counts for the two new cards. The limit for Attack of the Dead always follows actual seats. Turning off Zombie rules removes the three death-dependent cards without changing regular Attack quantities. From six seats up, one Skip becomes a Super Skip, except at ten with Streaking, where the split is seven Skips and five Super Skips. A fresh deal applies these changes. Old saved rounds retain their original cards.

## Save and resume

The server stores each move. In the lobby, choose **Save** and **Save & exit** to keep your seat. During a round the host can use the same controls to freeze the table, including bots and pending decisions. If everyone closes their tabs, the server also suspends the clock after a short disconnect grace period.

Use the same device and browser profile. Open **Resume game** on the home screen or use the original invite. For a paused table the host chooses **Resume play** when everyone is back. **Other rooms** lists additional recent seats. Use the remove button to forget a room. After inactivity, lobbies expire in 2 hours, active or paused matches in 24 hours and finished rounds in 48 hours. Spectators do not extend those deadlines.

**Leave with a bot** keeps the round going and hands hosting to another human if the host leaves. In a lobby, **Leave room** gives up the seat. Leaving or removing a room clears its recovery key. Save & exit keeps the seat. A network change or backgrounding the tab does not give up the seat.

For an active match, this browser saves the room code, private player ID, resume token and seat lease in local storage. Returning to the game requests a fresh snapshot. Only one tab can control the seat. An explicit leave or the end of a round invalidates its token. Keep these values private. Invite links contain only the room code.

Safari Private Browsing uses separate storage. A new private tab can lack the original seat, and closing the private session can erase it. Reopen the original browser profile if possible. If its credentials are gone, a nickname or code cannot restore a hand. **Watch game** shows public information only. You can join when the table returns to the lobby.


## Run locally

See [telemetry checks and maintenance](TELEMETRY.md) for the local synthetic error test, privacy limits, release drift and issue controls.

Use Node.js 24. Run `npm ci` and `npm run dev` to serve the Pages build and local Wrangler runtime together. Visit `http://127.0.0.1:4173/ExplodingPuppies/`. For backend-only development use `npm run dev:worker`. Run `npm test`, `npm run build` and `npm run test:worker` for the local checks.

## Where to make changes


| Area | Files |
| --- | --- |
| Card definitions, deck scaling, shared types | `game/model.ts` |
| Rules, actions, private views and bots | `game/engine.ts`, `game/memory.ts` |
| Round reports and table effects | `game/rounds.ts`, `app/reviews.tsx`, `app/effects.tsx` |
| Guest authentication and saved room state | `game/service.ts`, `worker/cloudflare.ts`, `app/identity.ts` |
| Home screen, lobby, table and prompts | `app/page.tsx`, `app/ui.tsx`, `app/play.tsx` |
| Layout and artwork | `app/globals.css`, `app/artwork.ts`, `public/cards/`, `public/dogs.webp` |
| Schema and tests | `worker/sqlite.ts`, `tests/` |

The local database starts empty. This repo contains source and assets only. Live player records, guest keys, deployment access, and production project IDs stay outside GitHub. Keep secret files and local databases out of commits.
