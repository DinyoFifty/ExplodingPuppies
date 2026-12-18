# Exploding Puppies

A multiplayer card game for 2 to 10 players. [Play the published game](https://exploding-puppies.memorableclematis5.chatgpt.site).

## Edit together in Codex

Connect the GitHub account that has collaborator access to this repository. In ChatGPT, choose Codex and work in Cloud. Start a task with this prompt, replacing the change in brackets.

> Check out DinyoFifty/exploding-puppies from the latest main branch. Create a new branch and implement [change]. Keep existing card rules unless the change requires it. Run npm test and npm run build. Open a pull request against main and explain how to test the change.

If the repository is missing from the picker, clone it with GitHub Desktop while signed in as the invited collaborator. Open the local folder in Codex on your computer.

Use one branch per change. Pull the latest main before starting. Check the diff together before merging. A GitHub merge updates this repository only. The site owner publishes the reviewed changes separately from the original Exploding Puppies project in ChatGPT Sites. To publish, ask ChatGPT on the owner account to compare the merged pull request with the current site, apply the approved changes, keep the existing hosting identity, database and audience, test, and publish.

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

The build produces the local worker configuration. Run the database command once per fresh development database. Open the local address printed by the dev server. Create a room and add a bot. For another human seat, use another browser profile and enter the room code. For additional test coverage, run `npm run simulate` to play 288 bot rounds across player counts and expansion settings.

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
