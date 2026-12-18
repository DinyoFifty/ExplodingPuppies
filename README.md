# Exploding Puppies

A multiplayer card game for 2 to 10 players. [Play the published game](https://exploding-puppies.memorableclematis5.chatgpt.site).

## Edit together in Codex

Connect the GitHub account that has collaborator access to this repository. In ChatGPT, choose Codex and work in Cloud. Start a task with this prompt, replacing the change in brackets.

> Check out DinyoFifty/exploding-puppies from the latest main branch. Create a new branch and implement [change]. Keep existing card rules unless the change requires it. Run npm test and npm run build. Open a pull request against main and explain how to test the change.

If the repository is missing from the picker, clone it with GitHub Desktop while signed in as the invited collaborator. Open the local folder in Codex on your computer.

Use one branch per change. Pull the latest main before starting. Check the diff together before merging. A GitHub merge updates this repository only. The site owner publishes the reviewed changes separately from the original Exploding Puppies project in ChatGPT Sites. To publish, ask ChatGPT on the owner account to compare the merged pull request with the current site, apply the approved changes, keep the existing hosting identity, database and audience, test, and publish.

## Barking Puppies

New rooms have this expansion on by default. The host can change it in Game setup before the next round. Bots count toward the table size. With Full deck turned on, a two- or three-player table uses the five-player quantities.

| Players | Barking Puppy | Tower of Power | Personal Attack | Share the Future | Alter the Future NOW | Potluck |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 2 | 0 | 1 | 1 | 1 | 0 |
| 3 | 2 | 0 | 1 | 1 | 1 | 1 |
| 4 to 5 | 2 | 1 | 2 | 2 | 1 | 1 |
| 6 to 8 | 2 | 1 | 3 | 3 | 2 | 2 |
| 9 to 10 | 2 | 1 | 4 | 4 | 3 | 2 |

When both Barking Puppies and Imploding Puppies are on, the regular Alter the Future (3×) count matches Share the Future. The Tower reserves six hidden cards before dealing. Select either Barking Puppy when you have both to choose a target. Like Shuffle NOW, Alter the Future NOW can wait for an ongoing move to finish.

## Good vs Evil and draw rules

Raising Heck comes with Good vs Evil. Peek at the bottom card and choose whether to take it or move it to the top. Both choices use one turn. If Imploding Puppies is on, it shares the existing Draw from the Bottom slots.

I’ll Take That comes with Barking Puppies. Pick a living rival before the Nope window. Their next completed draw goes to you, including a hazard, a bottom draw or a second card from Dig Deeper. The Tower only protects the hand. Skips and moving the bottom card to the top leave the claim active. Each rival can have one claim. Either player dying clears it.

| Players | Raising Heck | I’ll Take That | Attack of the Dead with Zombie rules |
| --- | --- | --- | --- |
| 2 | 1 | 1 | 0 |
| 3 | 1 | 1 | 1 |
| 4 to 5 | 2 | 2 | 2 |
| 6 | 2 | 3 | 2 |
| 7 to 8 | 3 | 3 | 2 |
| 9 to 10 | 4 | 4 | 2 |

Full deck uses five-player counts for the two new cards. The limit for Attack of the Dead always follows actual seats. Turning off Zombie rules removes the three death-dependent cards without changing regular Attack quantities. From six seats up, one Skip becomes a Super Skip. A fresh deal applies these changes. Old saved rounds retain their original cards.

## Save and resume

The server stores each move. In the lobby, choose **Save** and **Save & exit** to keep your seat. During a round the host can use the same controls to freeze the table, including bots and pending decisions. If everyone closes their tabs, the server also suspends the clock after a short disconnect grace period.

Use the same device and browser profile. Open **Resume game** on the home screen or use the original invite. For a paused table the host chooses **Resume play** when everyone is back. **Other rooms** lists additional recent seats. Only the 12 most recently active rooms appear here. You can open an older room with its code. Rooms expire after 30 inactive days.

**Leave with a bot** keeps the round going and hands hosting to another human if the host leaves. In a lobby, **Leave room** gives up the seat. A room code grants entry to an open lobby. The browser's private guest key identifies returning players. Clearing it removes access to previous seats and stats.

## Run locally

Use Node.js 24 and npm. In a fresh clone, run these commands from the project root.

~~~sh
npm ci
npm test
npm run build
npm run db:local
npm run dev
~~~

The build produces the local worker configuration. Run the database command once per fresh development database. Open the local address printed by the dev server. Create a room and add a bot. For another human seat, use another browser profile and enter the room code. For additional test coverage, run `npm run simulate` to play 704 bot rounds across player counts and expansion settings.

## Where to make changes

| Area | Files |
| --- | --- |
| Card definitions, deck scaling, shared types | `game/model.ts` |
| Rules, actions, private views and bots | `game/engine.ts` |
| Guest authentication and saved room state | `game/service.ts`, `app/api/game/route.ts` |
| Home screen, lobby, table and prompts | `app/page.tsx`, `app/ui.tsx`, `app/play.tsx` |
| Layout and artwork | `app/globals.css`, `app/artwork.ts`, `public/cards/` |
| Schema and tests | `db/`, `drizzle/`, `tests/` |

The local database starts empty. This repo contains source and assets only. Live player records, guest keys, deployment access, and production project IDs stay outside GitHub. Keep secret files and local databases out of commits.
