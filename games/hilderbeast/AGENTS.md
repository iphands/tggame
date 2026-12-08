# Notes for agents working on Hilder Beast

The party-game skeleton (roster, host, seat tokens, lobby, keyed DOM screens) and the real-time
loop come from `slurp/`. Shared code is imported from `@tggame/base`. Read `README.md` for the rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: speeds, boosts, the dash, catching, Beast doors, clocks, chores |
| `shared/src/map.ts` | what a map is; the hand-laid test house; `wallAt`, `kindAt`, `roomAt`, `spikesAt`, `outsideAt` |
| `shared/src/mapgen.ts`, `maps.ts` | the eight maps, laid out from plans by a seeded generator: odd-shaped rooms joined by passages; `MAPS` |
| `shared/src/sim.ts` | rules both sides run: `moveBody`, `speedOf`, `rayDist`, `sees` |
| `shared/src/body.ts` | one body's tick, run by the server for everybody and by a client for its own: speed, boosts, timers, the floor |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one round: bodies, boosts, pills, catches by touch, Beast doors, chores, exits |
| `server/src/game.ts` | `Game extends Roster`: lobby, modes, who wins, views, per-player snapshots |
| `server/src/bots.ts`, `path.ts` | bots for both sides; also drive a human's body while they are disconnected |
| `server/src/index.ts` | the `serveParty` wiring (own messages, the busy list), the tick loop and `broadcast()` for snapshots |
| `client/src/live.ts` | the round as the client knows it, fed by `snap`; not in the store |
| `client/src/predict.ts` | our own body replayed from the newest snapshot through the controls sent since; pure |
| `client/src/screens/play.ts` | camera, HUD, minimap, the frame loop; `scene()` works out each frame as plain facts and does everything that changes with it |
| `client/src/scene.ts` | what a frame is (`Scene`) and what draws one (`Renderer`); the few numbers of the drawing that are not a part in `art.ts` |
| `client/src/sight.ts` | the outline of what is in sight, as a ring of rays; `inSight`, as the GPU cannot clip to it |
| `client/src/input.ts` | keys, thumb stick and the two pads, read as one set of controls |
| `client/src/art.ts` | house (floors, standing walls, traps), Cousins, Beasts, pills, doors, chores: all drawn in code, each as parts (`cousinTorso`, `eyeWhite`…) put where a small pure function says (`cousinPose`, `pillStarAt`…) |
| `client/src/dressing.ts` | how a map is dressed, worked out once from the map: each room's floor, rugs, windows, which wall faces show. No canvas, so it is tested |
| `client/src/light.ts` | sight as light: the lamp we see by and the moonlight on the rest, multiplied over the picture |
| `client/src/juice.ts` | dust, sparks and rings, and each body's hop and after-images |
| `client/src/gl/renderer.ts` | the house drawn by the GPU (WebGL 1, the kit in `base/src/client/gl/`): the only drawing. A screen with no WebGL is told it cannot show the game; a context lost for good or a draw that throws is said over the picture (base's `gl/guard.ts`). Bakes each part of `art.ts` once into an atlas and draws quads; the lamp is a small lightmap multiplied over the picture. The canvas, the atlas and the plain shapes are base's `gl/stage.ts`; what is here is the house's own. `gl/fan.ts` is the sight outline as triangles |
| `client/src/cousins.ts`, `cousins.png`, `cousins/` | the sixteen looks a Cousin can have: one 4×4 sheet of 64 px cells, each facing right, feet on the bottom of the cell; and each at 192 px for the cutscene; `cousinCell`, `cousinBig`, `flipFor` |
| `client/src/label.ts` | a name or a word as a picture, baked once |
| `mocks/` | pages for trying a look before it is built: open one straight from disk. Not built, served or tested |

## Rules that must hold

- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`: time
  comes from `step(dtMs)`, chance from the injected RNG. Tests drive them directly.
- **The server owns the simulation.** A client sends `in` (stick, boost, action) and nothing else
  during play. The stick is cut to length 1; speed, energy, cooldowns, catches, doors, chores and
  who wins are all decided in `World` and `Game`. Never trust a position from a client.
- **A player is sent only what they can see.** `Game.snapFor` leaves out the other side unless it
  is in sight (`sees`, `SIGHT_R`), and filters events the same way. The client's dark is drawing
  only: hiding something there is not enough, it must not be in the snapshot.
- **Dread is a distance, never a direction.** `World.dread` sends a Cousin how near the nearest
  Beast is in `DREAD_STEPS` coarse steps, through walls. Keep it coarse and keep position out of it.
- **A ghost is a Cousin with `ghost` set** (Escape only). It is skipped by everything that acts on
  Cousins (`World.cousins()` leaves it out), is sent the whole house, and is never sent to the living.
- **A ghost's one power is the bump** (`World.bumpBeasts`): a throw for the Beast (`GHOST_SHOVE`,
  walls stop her, no catching on the way), a longer throw back for the ghost (both `F_FLUNG`), then a wait. Keep the throw far and the
  wait real, or ghosts can pin her.
- **A watcher has no body.** `Roster.watch` (in `base`, the same in every game) marks a player
  who only watches: never seated, sent the whole house. `Game.unseat` takes their body out of a
  round that is on. Keep watchers out of anything that counts or seats players.
- **A catch holds the round.** `Game` stops stepping the world for `CUTSCENE_MS` after a catch by
  a Beast and says so in every snapshot (`hold`, and to each player `me.still`, in whole
  ticks). Controls are still taken meanwhile, but a press made then is not kept. The round is judged when the hold ends, so the last catch is seen before the result.
- **Two channels.** `state` is per player and sent only when its JSON changes: keep anything that
  changes every tick (clock, positions, energy, chore progress) out of `StateView`. Sides are in
  `StateView` because they change only on a catch; bump `World.sidesRev` when they do.
- **`frame()` drains** the events. Call it once per broadcast, then `snapFor` per player.
- **One step, both sides.** `shared/src/body.ts` moves a body for one tick; the server wraps it with
  events, the client replays it from `me` (`SelfSnap`). Anything the step reads must be in `me`,
  unrounded. Nothing is nudged toward a snapshot; a correction is eased in the drawing only.
- **An input names its tick** (`seq`, `tick`) and is done on it, during a hold too. A late one is done
  on the next tick and reported in `me.slack`, which steers the client's lead. A press is latched
  when the controls arrive (`applyControls`), so a tap inside one tick still counts.
- **A catch is judged by what the Beast saw.** Every body's last places are kept (`World.seen`). A
  Beast, where she is now, is tested against where her own screen shows each Cousin: her round trip
  (`pingOf`, never what the page claims) plus the 75 ms others are drawn behind, 300 ms at most. The
  line of sight goes to that same place. A Cousin who is out or a ghost by now is not caught. Bots
  and dropped players see the present. A ghost's bump is judged the same way.
- **Bodies never block each other.** Keep it so: a predicted body stopped by a guess at where somebody
  else is heading is wrong far more often than right (measured in lightbike).
- **Walls are thinner than their squares.** A `#` square is a bar `WALL_T` thick joined to its
  wall neighbours (a block of four is filled), listed in `GameMap.walls`. Collision (`pushOut`),
  sight (`rayDist`) and drawing all go by those pieces; only the bots' paths go by squares.
- **The look is drawing only.** The lamp (`light.ts`) is cut to the very outline the dark was
  (`sightPath` in `play.ts`), dust and sparks are clipped to it, and nothing is drawn for a body
  the snapshot did not carry: a prettier house must never show more than the server sent. A wall's
  top is drawn exactly on its bar and its face hangs below (`WALL_H`), bodies in front, so nobody
  is ever hidden behind one. Floors, rugs and windows (`dressing.ts`) are decoration: nothing
  bumps into them. The floor and the walls standing on it are each one cached picture
  (`housePicture`, `wallPicture`); only traps and bodies are drawn each frame. Everything that only adds motion (hops, dust, after-images, the camera's
  lean and thump) is off under `reducedMotion()`.
- **One drawing, its looks in `art.ts`.** `scene()` in `play.ts` is the only place a frame
  changes anything (dust kicked up, a pill bursting, a noise forgotten); the `Renderer` only draws
  the `Scene` it is handed. A new look goes in `art.ts` as a part and a pure function saying where
  it goes (the join page and the catch's cutscene draw from the same parts): never a shape, a
  colour or a motion written out in `gl/renderer.ts` alone. The GPU cannot clip to the sight
  outline, so dust, sparks and motes are dropped unless wholly inside it (`inSight`): never shown
  late. Its lamp fades a lightmap pixel past the outline. A sprite is never held on to: ask the
  atlas for it by key each time it is drawn (baking one may empty the atlas). The dark corners and
  the red edge are drawn in the frame (`VIGNETTE`, `DREAD` in `scene.ts`). The minimap, the
  catch's picture and the words of the HUD are the page's. Beast doors are not drawn while
  `PORTALS_ON` is off.
- **Outside the house is nothing.** A wall square with no floor anywhere round it has no bars, is
  not drawn, and lights nothing on the minimap. `GameMap.zone` says which room each floor square
  is in (-1 for passages); floors are drawn and named by it.
- **Tests play in the hand-laid house** (`MAP` in `maps.ts`, not one of `MAPS`), where they know
  their way about: `helpers.table` gives `Game` that house alone. Bot tests and `maps.test.ts`
  go through the real `MAPS`.
- **Maps are code, not messages.** Both sides import `MAPS`; a round names its map by number and
  only what changes (pills, chore progress) travels. `mapgen.ts` must stay a pure function of the
  plan and its seed (its own RNG, integer maths only): change a plan or the generator and every
  client must be rebuilt with the server. `tests/maps.test.ts` holds each map to the rules: all
  squares reachable, and reachable without spikes; no Cousin starts in sight of the den; two ways
  out of every room.
- **Traps are a function of place and round time.** Goo and creaks come from the square a Cousin
  stands on, spikes from `spikesAt(timeMs, c, r)`. Nothing about a trap is sent; the client works
  them out for its own body, on the same tick. Round time is whole ticks (`rt`), never a sum.
- **Every round ends.** Both modes have a clock; `tests/bots.test.ts` plays whole bot rounds.
- **Tuning lives in `constants.ts`.** The bot test prints how each bot round went.
- **No binary assets but the Cousins.** Art is canvas code, sound is WebAudio, icons are generated.
  The pictures are the Cousin sheet (`client/src/cousins.png`, 64 px cells, drawn in the round) and
  each look at 192 px (`client/src/cousins/`, for the catch's cutscene, fetched as a round starts
  for whoever is in it). A Cousin is one of the sheet's sixteen
  (`COUSIN_NAMES`), with a ring in its player's colour about its feet, as two may look alike. Until
  the sheet has loaded a Cousin is drawn the old way, round in a bobble hat.
- **A look is the player's, picked in the lobby.** Every seat is given one by lot (`Player.look`,
  sent in `PlayerView`, never in a snapshot); `look` changes it, but not while a round is on. The
  page keeps the one chosen and sends it again after every `welcome`, as a seat dropped in the
  lobby comes back new.
- **Its own words.** Cousins, Beasts, chores, pills, Beast doors: no names, art or terms from
  other games.

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Add a method on `Game` that checks who and which phase.
3. Dispatch it in the `own` handler in `server/src/index.ts`.
4. Send it from the client with `send()`.
5. Test it in `tests/protocol.test.ts` and `tests/game.test.ts`.

## Testing

The game is drawn with WebGL only. The lag run gives its headless Chrome a GPU in software and fails
if the page said it could not draw; `SHOT=file.png` takes a picture. On a real screen, the heartbeat
(DEBUG on) says the longest
texture the GPU allows, the draw calls, how the gaps between frames were shared out, and how long our
own frame took (`js`): what is left of the gap is the browser's and the screen's, not ours to mend.
While a catch is showing, the house under it is drawn once and left (the round stands still), and
the heartbeat says the frame rate under the catch apart (`catch … fps`): that picture is the page's own.
`?bare` hides everything laid over the canvas, to tell what those layers cost a slow screen.

`npm test && npm run typecheck` must pass. For a live check use private ports, never 8097 or
5180 (someone may be playing there):

```sh
npm run build && PORT=8197 npx tsx server/src/index.ts   # serves the built client too
node scripts/smoke.mjs ws://localhost:8197 3 escape      # 3 socket players and 2 bots, one round
# or with hot reload: npx vite --port 5199, then open http://localhost:5199/?ws=ws://localhost:8197
```

To look at a catch without waiting for one, start the private server with `DEBUG_CATCH=1` and
send it `kill -USR2 <pid of the node process on the port>`: a Cousin is stood beside a loose Beast.

Netcode changes are judged on a pretend slow line, in a real browser, twice:

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18097 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/lagcheck.mjs 'http://localhost:18097/?lag=125&jitter=20' 120
node scripts/lagcheck.mjs 'http://localhost:18097/?lag=125&jitter=20&stall=300' 120
```

Restart the server between runs. On the steady line the body should never be put right; with stalls
only corrections larger than a body count. `tests/predict.test.ts` plays the predictor against a real
`Game` a trip away. `?net=1` shows the net graph, `?debug` puts the round on `window.hilderbeast`.

Commit in small conventional commits: `feat(hilderbeast): …`, `fix(hilderbeast): …`.
