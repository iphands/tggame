# Shove

A physics sumo party game for 2 to 8 players, one screen each. Everybody is a round body on the
same clay ring. Steer, dash, and shove every rival past the straw rim — the last body in the ring
takes the round, and the ring itself starts closing after a while. First to 3 round wins is the
champion. Bots happily make up the numbers.

```sh
npm install        # once, at the repo root
npm run dev        # http://localhost:5182 (server on 8099), hot reload
npm test           # the rules, no server needed
npm run typecheck
npm run build && npm start   # production build on http://localhost:8099
```

Phones on the same Wi-Fi join at `http://<your-ip>:5182`.

## Rules

- **Steer.** Drag anywhere on the screen (your body heads the way your finger does), point with
  the mouse, or use the arrow keys / WASD. Your body accelerates toward wherever you point and
  keeps sliding — the clay is slippery.
- **Dash.** Press the DASH button (or Space) to lunge toward wherever you are steering. It has a
  cooldown, shown on the button. A dash is how you put a rival over the rim.
- **Fall.** A body whose centre goes past the straw rim is out of the round. The last body in the
  ring wins it. The body that bumped somebody hardest just before they fell gets the credit.
- **Knockback.** How a bump is shared out is the host's choice, made in the lobby before the match:
  **Classic** (bump for bump), **Middle** (the body nearer the rim flies and the middle is solid),
  **Momentum** (the body driving in wins the exchange), **Sumo rule** (the middle and the charge
  both count) and **Blast** (every hard hit explodes both bodies apart). Whichever one the match is
  on rides along on the ring's line while you play.
- **The ring closes.** Fifteen seconds in, the rim starts moving inward and will not wait for you.
  It keeps closing until it is too small for two bodies to share, so the ring itself decides every
  round — there is no round clock. If the last two go out together, the one holding the middle takes it.
- **Bumpers.** The moment the ring starts to close, pinball bumpers begin dropping onto the clay —
  never before — and the table fires whoever touches them: arrive fast enough and you are bounced
  back with the bumper's own kick added on top; a graze only slides off. Each round of the match
  allows one more than the last, the closing rim abandons them like power-ups, and the host can
  turn them off in the lobby. A bumper's fling does not steal credit: the last body that bumped
  whoever it fired still owns the fall.
- **Power-ups.** Four lie on the ring now and then, and a body picks one up by touching it:
  🏋️ **Heavy** (much heavier and bigger, for shoving), 🧈 **Grease** (slide far), ⚡
  **Overcharge** (dashes much stronger), 🪶 **Feather** (light, small and quick). They last a few
  seconds each; what you carry shows under the ring.
- **Rounds and match.** One round each time until somebody has 3 round wins; that player is the
  champion. Between rounds you see who took it and how close everyone is.
- **Players.** Late arrivals watch one round and get a body on the next: when every seat is taken,
  the last Rival is shoved out to make room for them. A player who drops off keeps the seat (their
  body steers itself meanwhile) and can come straight back.
- **Host.** The first player picks up to 8 in the ring, adds Rivals (bots), picks the knockback
  rule and whether the table gets bumpers, and starts the match.

## Just watching

A screen can watch without playing: press **Just watch** on the join screen, or in the lobby.
For a TV, open the game with `?watch=1` on the end of the address: it goes straight in as "TV"
and never takes a seat, in this game or the next. `?watch=0` undoes it. The watching screen sees
the whole ring, as anyone waiting for a body does.

## How it works

The server owns the simulation: 60 fixed ticks a second, snapshots 30 times a second. Clients send
only where their body should head and when to dash. A client moves its own body ahead of the
server with the same `stepBody()` and eases everything else toward what the server says. See
`AGENTS.md`.

Prediction carries a body through aims and dashes and never through a collision, so the knockback
rule cannot pull it away from what the server says: a rule only changes how big a correction is.

Everything on screen is drawn in code (`client/src/art.ts`); sounds are synthesised. No binary
assets.

`scripts/smoke.mjs` plays socket clients through a match against a running server and reports the
snapshot rate and size. `scripts/lagcheck.mjs` plays the real page on a pretend slow line and
reports how often the body had to be put back. Add `?debug` to the page's address to get the ring
as the page sees it on `window.shove`.
