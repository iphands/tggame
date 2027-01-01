# Hilder Beast

A chase game for 2 to 24 players, one screen each. The round starts with one **Hilder Beast** and
a house full of **Cousins**. Every Cousin the Beast catches becomes a Beast and joins the hunt.

```sh
npm install        # once, at the repo root
npm run dev        # http://localhost:5180 (server on 8097), hot reload
npm test           # the rules, no server needed
npm run typecheck
npm run build && npm start   # production build on http://localhost:8097
```

Phones on the same Wi-Fi join at `http://<your-ip>:5180`.

## Rules

- **Move.** WASD or the arrow keys; on a phone, drag a thumb anywhere. No momentum: you go where
  you push, and slide along walls.
- **Sight.** You see as far as your eyes reach and never round a corner. The other side is only
  drawn (and only sent to you) while it is in your line of sight. Your own side is always marked.
- **Dread.** A Cousin feels a Beast coming before they can see it, walls or no walls: the edges
  of the screen turn red and a heartbeat with a creeping tune starts up, redder, louder and
  faster the nearer it is: the tune climbs and doubles its pulse, high notes saw across it,
  and when she is nearly on you it is hammered out with a shriek on top. It says how near, never which way.
  A scared Cousin also shivers (and sweats, when it is very near) for anyone who can see them;
  it changes nothing about how they move.
- **Cousins** hold **Boost** (Space) to run faster. It burns energy: a full bar is four seconds.
  **Pills** on the floor give back 40 %, and come back 20 seconds after they are taken.
- **The Beast** catches a Cousin by **touching** them. What counts is what the
  Beast's own screen shows, so on a slow connection a Cousin can be caught a step past her reach. On foot it is no faster than a Cousin, so
  it has two boosts: **Boost** (Space), a big burst on a 10-second cooldown, and **Dash** (E), a
  quick small one every 4 seconds. After a catch its touch is harmless for a moment, so a
  huddle is not swept in one step (in Escape it is for longer: see there).
- **Beast doors** (paired swirls in the floor that carried a Beast across the map) are switched
  off for now: they took away from the chase. `PORTALS_ON` in `shared/src/constants.ts` brings
  them back.
- **Caught.** Every catch stops the round for everybody for 4 seconds, clock and all, while it
  is shown: Hilder bites, the Cousin turns, each with their name on a plate over their head, and
  almost at once one of her sayings is slammed up over them, big, in the middle of the screen. When
  the round goes on, the new Beast stands frozen for a moment longer before it can hunt.
- **The start.** The Cousins can run at once. The first Beast starts somewhere different each
  round, never in sight of a Cousin or near one, and is held there for 3 seconds: a big, faint
  3-2-1 counts it down on every screen. Players take turns at starting as the Beast.

### Last Cousin Standing

No chores and no way out. The last Cousin left uncaught wins. Cousins still free after 4 minutes
win too; with two players, that is how the Cousin wins.

### Escape

- **One Beast, all round.** A Cousin caught in Escape does not become a Beast. They become a
  **ghost**: out of the game, but free to drift through the walls and watch the whole house. The
  living cannot see ghosts.
- **A catch winds her.** For 3 seconds after the round goes on, the Beast moves at a third of her
  speed, cannot boost or dash, and her touch is harmless: time for anyone near to get away. Stars
  go round over her head and a ring about her runs out, for anyone who can see her, and every
  screen says she is winded and for how much longer (never where she is).
- **Ghosts can bump.** A ghost that touches the Beast throws her about nine squares away from it
  (a wall stops her), and she can catch no one while she flies. She lands dizzy: for half a second
  more she is slow and harmless, as after a catch. The ghost is thrown about seven
  squares back the other way for it. Everyone sees a "Boo!" where it happened.
- **Ghosts share the wait.** After a bump that ghost cannot bump again for 2.5 seconds for every ghost
  there is: 2.5 with one, 7.5 with three. A crowd of them bumps her no oftener than one would. A
  ghost's own screen counts down to its next bump.
- **No pinning her down.** Once the Beast has her breath back from a bump, no ghost can bump her for a
  second more. All that while a golden ring glows about her; a ghost that touches her then keeps its bump.
- **Her dash beats a ghost.** A ghost that runs into the Beast in her dash is the one sent flying
  ("Bonk!"), and has its wait all the same. She carries on.
- Chores are spread through the house: one more than there are Cousins (3 to 7).
- Stand at a chore and hold the action (E) to work on it. One Cousin takes 8 seconds; each helper
  adds 60 %. Walk away whenever you like: the work done is kept.
- **A chore pays.** Everyone at a chore when it is finished gets 40 % energy, as from a pill.
- **Working makes noise.** The first 3 seconds of work on each chore are quiet (once: leaving and
  coming back does not make it quiet again). Then the Beasts hear it, at once and every 3 seconds.
  They are shown roughly where, never exactly, and the workers are told they were heard.
- **Two exits.** The last chore but one opens the first exit, whichever chores those were, so
  the Beast cannot win by guarding one chore. The last chore opens the second. Which exit opens
  first is picked by lot each round. Touch an open exit and you are out, at once. Whoever gets
  out is safe and watches the rest of the round.
- The round goes on until nobody is left in the house: every Cousin has got out or been caught,
  or 6 minutes have passed. The Cousins win if at least one of them got out; the Beasts win if
  nobody did.

## Speed

The host picks how fast a round is played: **Default**, **Fast** (everybody 25 % quicker) or
**Faster** (50 % quicker). It speeds up walking, boosts and dashes for Cousins and Beasts alike;
clocks, cooldowns and traps keep their own time.

## Maps and traps

Eight maps: the Old House, the Barn, the Wine Cellars, the Hedge Maze, the Attic, the Boathouse,
the Fairground and the Old Hotel. The host picks one in the lobby, or leaves it on "Random map",
which never plays the same map twice running.

No map is a box. Each is a sprawl of rooms of all shapes (L-shapes, crosses, rounded halls,
rooms with corners cut away) with dark gaps between them, joined by narrow hallways and wide
breezeways. Every room has at least two ways out, and there are loops to run round. Walls are
thin, and the furniture is thin too: posts, short bars and L-shaped corners to dodge round.

Every map has traps. They only ever trouble Cousins: Beasts and ghosts walk straight over them.

- **Goo** (green pools) halves a Cousin's speed while they wade through it.
- **Spikes** go down, flash amber as a warning, then come up, on a 3-second turn; neighbouring
  spikes take turns, so there is always a moment to cross. A Cousin on them when they are up
  loses 30 % energy and limps, with no boost, for 1.6 seconds. There is always a way round.
- **Creaky boards** (pale, cracked planks) creak under a moving Cousin, and the Beasts are shown
  where, just as they are for a chore. A bot Beast goes to look more often than not.

## Just watching

A screen can watch without playing: press **Just watch** on the join screen, or in the lobby.
For a TV, open the game with `?watch=1` on the end of the address: it goes straight in as "TV",
never takes a seat, and shows the whole house with nothing hidden. `?watch=0` undoes it.

## Bots

The host can fill the house with bots. They play either side with only what a player in their
place could see, and they take over for anyone whose connection drops until they come back.

Every number above is in `shared/src/constants.ts`.
