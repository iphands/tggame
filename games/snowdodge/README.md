# Snow Dodge

Snowball dodgeball for 1 to 16 players, one screen each. Two teams, **Frost** and **Ember**, face
each other across a fence. Pack a snowball, lob it over, and get out from under theirs. Jail the
whole other side to take the round. Bots even up the sides.

```sh
npm install        # once, at the repo root
npm run dev        # http://localhost:5183 (server on 8100), hot reload
npm test           # the rules and the netcode, no server needed
npm run typecheck
npm run build && npm start   # production build on http://localhost:8100
```

Phones on the same Wi-Fi join at `http://<your-ip>:5183`.

## Rules

- **Sides.** When the host starts, humans are dealt onto the two sides in turn and bots even them
  up. A lone player gets a bot to play against. Someone who joins mid-match is dealt onto the
  smaller side at the next round, taking a bot's place if the court is full.
- **Pack a snowball.** Stand still with empty hands for a moment (0.42 s; 0.9 s in jail, where the
  snow is trodden flat). You carry one at a time.
- **Throw.** Touch the other side's court (or click anywhere) and lift to throw at that spot. Hold
  first to wind up: the longer, the faster and flatter the throw, up to a full charge in 0.7 s.
  Winding up slows you down. A throw is a lob: it lands where its **shadow** is, marked by a dashed
  ring, and only the landing counts.
- **Get out from under it.** Anyone on the other side within the splash when it lands is hit and
  goes to **jail**, the strip behind the thrower's back line. **DIVE** (or Shift) slides you out fast,
  and then needs a couple of seconds before the next.
- **Catch.** **CATCH** (or Space) plants your feet and puts both arms out for a quarter of a second,
  dropping whatever you held. A ball that comes down right on you meanwhile is caught: the thrower
  goes to jail, and your teammate who has been in jail longest comes back. A ball on the edge of
  the splash still hits you.
- **Jail.** From jail you can still pack and throw, at the other side from behind. Hit one of them
  and you are free again.
- **Bot skill.** The host picks **Easy**, **Normal** or **Hard** in the lobby: Normal is the tuning
  players settled on, Hard the old sharp bots, Easy a tenth worse again on every facet.
- **The round.** A side with nobody left on the court loses it. After 50 s the back lines start to
  creep in toward the fence, so nobody can hide at the back. The first side to the host's number of
  round wins (2, 3 or 5) takes the match.

A phone in portrait turns the court so your side is at the bottom; a wide screen puts it on the
left. A screen that only watches (a TV) shows Frost on the left.

## The netcode

The server is 125 ms away, so everything is judged on that line (see the root `AGENTS.md`).

- **Every command is stamped** with the server tick it is for: the stick, dive, catch, wind-up and
  throw. The page does each one on that tick in its own prediction, with the same code the server
  runs (`shared/src/sim.ts`). It replays from every snapshot, and a correction is eased in the
  drawing only (`client/src/predict.ts`).
- **A snowball is a pure function of its throw**: from, to, the tick it left the hand and the tick it
  lands (`ballAt`). It is sent once, as an event, not as a position 30 times a second; a screen that
  has just joined gets the whole list.
- **Each ball is drawn on the clock that is fair to whoever it threatens.** One coming at your side
  is drawn at your own predicted moment, the one your body is judged at. Yours leaves your hand at
  once and is slowed a touch, so it lands when the others are drawn at its landing tick. Every
  other ball is drawn with the others, a little in the past.
- **A landing waits for its player.** The server settles a landing on a player only once it has a
  command of theirs stamped after the landing tick (stamps never go down and the line keeps
  order), and never more than 300 ms after it. The page says where its stick is every 100 ms while on the
  court, so on a steady line the wait is short. A catch made in time on your screen is a catch,
  even when a stall holds it back.

## Layout

See `AGENTS.md`.
