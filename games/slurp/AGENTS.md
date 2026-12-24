# Notes for agents working on Slurp

The party-game skeleton (roster, host, seat tokens, lobby, keyed DOM screens) comes from
`spoons/`; the real-time loop comes from `arena/`. Shared code is imported from `@tggame/base`.
Read `README.md` for the rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: table, food tiers, growth, physics, clock, stars |
| `shared/src/sim.ts` | rules both sides run: `holeRadius`, `canEat`, `massForTier`, `moveHole`, `holeStart` |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one table: hole movement, suction, swallowing, shoving, food collisions, spills |
| `server/src/course.ts` | how much food and where; `foodCounts` guarantees the course can be cleared |
| `server/src/game.ts` | `Game extends Roster`: phases, courses, clock, stars, stats, views, snapshots |
| `server/src/bots.ts` | `botAim`; also steers a human's hole while they are disconnected |
| `server/src/index.ts` | the `serveParty` wiring (own messages, the busy list), the tick loop and `broadcast()` for snapshots |
| `client/src/live.ts` | the table as the client knows it, fed by `course` and `snap`; not in the store |
| `client/src/screens/play.ts` | camera, own-hole prediction, HUD, the frame loop; `scene()` works out each frame as plain facts and does everything that changes with it |
| `client/src/scene.ts` | what a frame is (`Scene`) and what draws one (`Renderer`); the numbers and small sums of the drawing (`foodPose`, the rings, the words) |
| `client/src/gl/renderer.ts` | the table drawn by the GPU (WebGL 1, on base's `gl/stage.ts`), the only drawing: a screen with no WebGL is told it cannot show the game. Food and words are baked once into an atlas and drawn as quads, the blanket is one picture |
| `client/src/minimap.ts` | the little map of the whole table, on a small 2D canvas over the corner (`.minimap`) |
| `client/src/predict.ts` | our hole carried forward from a snapshot through the aims sent since (a slow line) |
| `client/src/art.ts` | food, holes, blanket: all drawn in code, each as a part the GPU's drawing and the join page both use (`paintFood`, `pitFill`, `blanketPicture`) |

## Rules that must hold

- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`: time
  comes from `step(dtMs)`, chance from the injected RNG. Tests drive them directly.
- **The server owns the simulation.** A client sends `aim` and nothing else during play; the
  server clamps it to the table. Never trust a position from a client.
- **Two channels.** `state` is per player and sent only when its JSON changes: keep anything that
  changes every tick (clock, counts, positions) out of `StateView`. `course` carries a whole
  table once (and again to anyone who joins or reconnects); `snap` carries holes, the food that
  moved, and events. Food that is not moving must cost nothing per snapshot.
- **`snapshot()` drains** the moved-food list and the events. Call it once per broadcast.
- **Every course can be cleared.** If the team splits the food evenly (the worst case), each hole
  still reaches every tier, because of `TEAM_SHARE`. `tests/course.test.ts` checks every course
  and player count. Changing tiers, growth or counts must keep that test green.
- **A leaving hole hands its mass on** (`World.removeHole`), for the same reason.
- **`moveHole` is shared** by server and client prediction. Change it in one place only, and keep
  holes free of anything the client cannot predict (they are never blocked or pushed).
- **A finger steers with base's thumb stick** (`createSteer`, `client/steer.ts`, which Sumo uses too). It gives an
  aim *point* `AIM_LEASH` from the hole, so the protocol carries `aim`, never a direction; let go, the aim is
  the hole itself and it stops. How hard it is pushed goes along as `pace`, a share of the top speed (`stickPace`,
  `STICK_MAX_PACE`): never shorten the aim to go slower, or the hole runs into it and stops whenever the line stalls.
  The mouse and the keys send a pace of 1.
- **Tuning lives in `constants.ts`.** The bot test prints how long bot teams take per course;
  the normal clock is roughly twice a solo bot's time.
- **Decoration goes first.** Crumbs, steam, glints and the prize's glow are drawn only while `lively`
  (base's `decorated`): not on a screen that had to step its picture down, nor for a player who asked
  for less motion.
- **No binary assets.** Art is canvas code, sound is WebAudio, icons are generated.
- **One drawing, its looks in `art.ts`.** `scene()` in `play.ts` is the only place a frame
  changes anything (food easing, a pulse fading, a spark forgotten); the `Renderer` only draws the
  `Scene` it is handed. A new look goes in `art.ts` as a part, and its numbers and motion in
  `scene.ts`; `gl/renderer.ts` uses those, never a shape, a colour or a motion of its own. It
  never holds on to a sprite: it asks the stage for it by key each time. The little map is 2D, on
  a small canvas of its own over the GPU's picture (`minimap.ts`, `.minimap`).

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Add a method on `Game` that checks who and which phase.
3. Dispatch it in the `own` handler in `server/src/index.ts`.
4. Send it from the client with `send()`.
5. Test it in `tests/protocol.test.ts` and `tests/game.test.ts`.

## Testing

`npm test && npm run typecheck` must pass. For a live check use private ports, never 8095 or
5178 (someone may be playing there):

```sh
npm run build && PORT=8195 npx tsx server/src/index.ts   # serves the built client too
node scripts/smoke.mjs ws://localhost:8195 3 2           # 3 socket players, 2 courses
# or with hot reload: npx vite --port 5199, then open http://localhost:5199/?ws=ws://localhost:8195
```

The lag run plays the real page in a headless Chrome (with a GPU in software) on a pretend slow line
and fails if the hole is put back too often, or if the page said it could not draw; `SHOT=file.png`
takes a picture:

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18095 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/lagcheck.mjs 'http://localhost:18095/?lag=125&jitter=20' 60
node scripts/lagcheck.mjs 'http://localhost:18095/?lag=125&jitter=20&stall=300' 60
```

Restart the server between runs. On a real screen, the heartbeat (`?debug=1`) says `gl` or `2d` and
the draw calls. `?debug` puts what the lag run reads on `window.slurp`.

Commit in small conventional commits: `feat(slurp): …`, `fix(slurp): …`.
