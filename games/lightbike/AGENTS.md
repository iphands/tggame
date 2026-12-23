# Notes for agents working on Lightbikes

The party-game skeleton (roster, host, seat tokens, lobby, keyed DOM screens) and the real-time
loop come from `slurp/`. Shared code is imported from `@tggame/base`. Read `README.md` for the
rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: pace, toys, the closing rim, match length, bots |
| `shared/src/sim.ts` | directions, turns and their queue: `queueTurn`, `arriveAndTurn` |
| `shared/src/ride.ts` | one tick of riding, run by the server and replayed by the client: speed, arrivals, late turns, the skid, the buster |
| `shared/src/arenas.ts` | the floors, their blocks, and `spawns()` |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one round: what riding means (points, events), who is out and when, the rim |
| `server/src/bots.ts` | `pilot()` and the flood fill `room()`; also rides a dropped human's bike |
| `server/src/game.ts` | `Game extends Roster`: phases, rounds, scoring, views, snapshots |
| `server/src/index.ts` | the `serveParty` wiring (own messages, the busy list), the tick loop and `broadcast()` for snapshots |
| `client/src/predict.ts` | `Predictor`: where everything is drawn, replayed from the newest snapshot every frame; pure |
| `client/src/grid.ts` | the floor's cells, worked out from the lines; the same as the server's own |
| `client/src/lead.ts` | how far ahead our own bike rides, and the clock it rides by |
| `client/src/live.ts` | the page's one `Predictor`, fed by `arena` and `snap`; not in the store |
| `client/src/screens/play.ts` | camera, HUD, the frame loop; `scene()` works out each frame as plain facts and does everything that changes with it |
| `client/src/scene.ts` | what a frame is (`Scene`) and what draws one (`Renderer`); the few numbers of the drawing |
| `client/src/gl/renderer.ts` | the floor drawn by the GPU (WebGL 1, on base's `gl/stage.ts`), the only drawing: a screen with no WebGL is told it cannot show the game. The ground is one picture; lines, bikes and sparks are quads |
| `client/src/gl/lines.ts` | a line of light cut into pieces that never overlap, so a see-through stroke is no stronger at its corners; pure |
| `client/src/minimap.ts` | the little map of the whole floor, on a small 2D canvas over the corner (`.minimap`) |
| `client/src/input.ts` | the arrow pad, swipes and keys: all of them name a way across the *screen* (`face`), which `play.ts` turns into one on the floor; `padArrow` is pure |
| `client/src/art.ts` | floor, lines and bikes: all drawn in code, with the numbers the GPU's drawing goes by (`lineStrokes`, `BIKE`, `groundPicture`); the join page draws from the same parts |

## Rules that must hold

- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`: time
  comes from `step(dtMs)`, chance from the injected RNG. Tests drive them directly.
- **The server owns the simulation.** A client sends `turn`, `boost`, `brake` and `bust` and nothing else
  during play. Never trust a position from a client.
- **One replay, no state.** Every frame, every bike is ridden again from the newest snapshot by
  `stepBikes`, the code the server runs. Nothing is nudged toward a snapshot. A change to riding
  goes in `ride.ts`, never in one side only. Anything a replay needs must be in the snapshot
  (`BikeSnap`, or `You` for what is the rider's own).
- **A turn names its cell.** `turn` carries `at`, the count of the cell (the bike's `odo`) it is
  for, and `seq`, so that a snapshot (`you[0]`) can say which turns the server has had. The client
  rides a round trip and a little ahead of the snapshots, so the cell is normally still ahead of
  the server's bike when the turn lands.
- **A late turn is taken where it was made** (`takeBack`): only that bike moves back, only along
  its own straight, and only if it is no later than 50 ms plus the rider's round trip, 300 ms at
  most. Nobody who hit the line it takes back is brought back.
- **A crash is provisional: the skid.** A bike that meets something is held at its face for one
  cell of riding plus the rider's round trip (300 ms of it at most), and a turn gets it out. It
  refills with riding. The round trip is `pingOf`, never what the page claims; bots have none.
  A crash counts from when the bike met the thing (`World.met`), so being far away outlives nobody,
  and a round is not decided while the last bike is held (`World.settled`).
- **What is done at a wall, or with the buster, names its time** (`t`), because there is no cell to
  name. It is never done before that time, wherever the bike is by then.
- **The brake is a press and a release, each with its time** (`t`, and a `seq` shared with the
  turns). It is far too strong to be learnt of from a snapshot, as the boost is: both sides start
  it on the same tick, the server by holding it (`Bike.brakes`) and the client by replaying it
  until a snapshot shows it (`coming` in `predict.ts`). One that comes late is made good
  (`makeGood` in `ride.ts`), within the same limit as a late turn, and by both sides. The bar travels in ten-thousandths for its
  sake: in hundredths, a brake that ran dry put the bike back a dozen times a minute.
- **Collisions are cells.** `World.occ` holds 0, `WALL`, or 1 + the bike's index. A bike claims a
  cell on arriving in it. Keep it that way: no line segments, no widths. A cell holds exactly the
  lines drawn through it (`tests/grid.test.ts` compares both sides): whatever frees a cell hands it
  to a line that was busted through there.
- **Two channels.** `state` is per player and sent only when its JSON changes: keep anything that
  changes every tick out of `StateView`. `Game.rev` tells `index.ts` when a score or phase moved
  on its own. `arena` carries a whole floor once (and again to anyone who joins or reconnects),
  lines included; `snap` carries the bikes still riding and events, and in front of them `you`, spliced
  in for each rider alone. A line is corner events only: a bike
  riding straight costs nothing beyond its own entry.
- **`snapshot()` drains** the events. Call it once per broadcast.
- **Others are drawn where they are known to be**, with a dim stretch ahead to where they will be
  by our own bike's time. The stretch is a warning and must never stop our bike: it was tried, and
  rivals swerve so often that it caused ten corrections for every one it saved.
- **Every floor works for 2 to 16.** `tests/arenas.test.ts` checks every floor and rider count:
  blocks on the floor, spawns clear for ten cells, nobody walled off. New floors go in `PLANS`.
- **Bots play by the rules.** They only queue turns and press the same two buttons (they never brake). They treat
  the two cells in front of every other bike as taken; that one rule removed most head-ons.
- **No round lasts for ever.** The rim closes in (`SHRINK_AFTER_MS`). A bot test checks it.
- **Tuning lives in `constants.ts`.**
- **No binary assets.** Art is canvas code, sound is WebAudio, icons are generated.
- **One drawing, its looks in `art.ts`.** `scene()` in `play.ts` is the only place a frame
  changes anything (sparks flying and dying, the shake of a crash); the `Renderer` only draws the
  `Scene` it is handed. A new look goes in `art.ts`, as numbers or a part `gl/renderer.ts` uses:
  never a shape, a colour or a motion in the renderer alone. The GPU's lines rest on what a line
  is here: along the grid, square turns, no stroke wider than a cell (`gl/lines.ts`). The little
  map is 2D, on a small canvas of its own over the GPU's picture (`minimap.ts`, `.minimap`).
- **Its own words.** No names, art or terms from other light-cycle games or films.

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Add a method on `Game` that checks who and which phase.
3. Dispatch it in the `own` handler in `server/src/index.ts`. If it is sent many times a second,
   add it to the `busy` list that skips `sync()`.
4. Send it from the client with `send()`.
5. Test it in `tests/protocol.test.ts` and `tests/game.test.ts`.

## Testing

`npm test && npm run typecheck` must pass. For a live check use private ports, never 8096 or
5179 (someone may be playing there):

```sh
npm run build && PORT=8196 npx tsx server/src/index.ts   # serves the built client too
node scripts/smoke.mjs ws://localhost:8196 3             # 3 socket players and a bot, one short match
# or with hot reload: npx vite --port 5199, then open http://localhost:5199/?ws=ws://localhost:8196
```

Netcode changes are judged on a pretend slow line, in a real browser, twice:

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18096 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/lagcheck.mjs 'http://localhost:18096/?lag=125&jitter=20' 120
node scripts/lagcheck.mjs 'http://localhost:18096/?lag=125&jitter=20&stall=300' 120
```

It steers (and brakes) a bike among bots and fails when the bike was put back more than six times a minute.
Its headless Chrome has a GPU in software, and the run fails if the page said it could not draw;
`SHOT=file.png` takes a picture.
Restart the server between runs. `tests/predict.test.ts` plays the client against a real `Game` a
trip away. `?debug` puts the `Predictor` on `window.lightbikes.pred`; `pred.net` counts the
corrections and how long they were.

Commit in small conventional commits: `feat(lightbike): …`, `fix(lightbike): …`.
