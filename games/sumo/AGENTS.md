# Notes for agents working on Shove

The party-game skeleton (roster, host, seat tokens, lobby, keyed DOM screens) and the real-time
loop come from `slurp/` and `lightbike/`. Shared code is imported from `@tggame/base`. Read
`README.md` for the rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: ring, bodies, power-ups, bumpers, the match, bots |
| `shared/src/sim.ts` | rules both sides run: `stepBody`, `collideBodies`, `collideBumper`, `applyDash`, `tuning`, `bodyRadius`, `dashMult`, `offRing`, `startPos`; and the knockback rules: `knockMasses`, `applyShove`, `centreShare`, `chargeShare` |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one round: bodies, bumps, power-ups, bumpers, falls, the rim holding bodies in |
| `server/src/game.ts` | `Game extends Roster`: phases, rounds, the closing ring, stats, views, snapshots |
| `server/src/bots.ts` | `botThink`; also steers a human's body while they are disconnected |
| `server/src/index.ts` | the `serveParty` wiring (own messages, the busy list), the tick loop and `broadcast()` for snapshots |
| `client/src/live.ts` | the ring as the client knows it, fed by `snap`; not in the store |
| `client/src/screens/play.ts` | camera, own-body prediction, HUD, the frame loop; `scene()` works out each frame as plain facts and does everything that changes with it |
| `client/src/scene.ts` | what a frame is (`Scene`) and what draws one (`Renderer`); the numbers of the drawing |
| `client/src/gl/renderer.ts` | the ring drawn by the GPU, the cheap version (WebGL 1, on base's `gl/stage.ts`), the only drawing: a screen with no WebGL is told it cannot show the game. The ring, prints, sparks and words are the GPU's; bodies, bumpers and power-ups are `art.ts`'s parts, each baked once into the atlas and put where `bodyLayout`, `bumperLook` and `powerLook` say. Only the falls are painted with 2D each frame, on a half-size picture, while somebody is falling |
| `client/src/predict.ts` | our body carried forward from a snapshot through the aims and dashes sent since |
| `client/src/art.ts` | ring, bodies, power-ups and bumpers: all drawn in code, a body as parts (`bodyTorso`, `bodyHead`, `bodyEye`…) put where `bodyLayout` says, with its rings as numbers (`bodyRings`) |
| `client/src/hall.ts` | the hall round the ring (swept earth, the crowd, the lanterns) as one picture painted once; dim on purpose, so no head in it is taken for a body |
| `client/src/outs.ts` | the four ways a body goes out of the ring, and how each one is drawn |
| `client/src/input.ts` | keys and the thumb stick (Hilderbeast's), read as one set of controls |

## Rules that must hold

- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`: time
  comes from `step(dtMs)`, chance from the injected RNG. Tests drive them directly.
- **The server owns the simulation.** A client sends `aim` and `dash` and nothing else during play.
  Never trust a position from a client.
- **Two channels.** `state` is per player and sent only when its JSON changes: keep anything that
  changes every tick (positions, the ring, the countdown) out of `StateView`. `snap` carries the
  bodies, the power-ups and what just happened.
- **`snapshot()` drains** the events. Call it once per broadcast.
- **The ring is a pure function of round time** (`ringRadius` in `constants.ts`): the server
  shrinks it, the client draws the same one. A body is out when its centre passes the rim
  (`offRing`, `FALL_MARGIN` past it).
- **Prediction replays, it does not lean.** The client carries its own body forward from the
  newest snapshot through the aims and dashes sent since, with the very `stepBody()`/`applyDash()`
  the server runs. Nothing is pulled toward a snapshot beyond a short ease; a big gap is a cut.
  Change the physics in `sim.ts` only, and both sides move with it.
- **The movement control is Hilderbeast's thumb stick.** `client/src/input.ts` shows the stick under
  the thumb, cuts it to a direction and lets go stop the body. Sumo's body answers an aim *point*, so
  the stick turns its direction into one (`pos + dir * AIM_LEASH`); keys (WASD/arrows) and a desktop
  mouse steer the same way. The protocol still carries `aim`, never a direction.
- **A fall is credited to the last body that bumped it** (`pusher`/`pushedAt`, `PUSH_MEMORY_MS`),
  so a shove lands even when the victim slides out a moment later.
- **The knockback rule is the host's.** Picked in the lobby (`settings`), handed to every round's
  `World`, and never changeable once a match is on. A mode's whole idea is one row of
  `KNOCKBACK_RULE` in `constants.ts`: what it weighs (the middle, the charge), how big a difference
  between the two bodies earns the whole anchor, what that anchor is worth as mass, how springy the
  bump is, and whether it shoves. Only the *difference* counts, so two equally planted or equally
  quick bodies trade the usual bump. Prediction never collides, so a rule cannot desync a body: it
  only changes how big a correction is.
- **Bumpers turn up as the round goes on, never before.** The first drops when the ring starts to
  close (`BUMPER_FIRST_MS` is `GRACE_MS`), one every `BUMPER_EVERY_MS` while the round's share
  allows. The share is the host's pick in the lobby (`settings.bumpers`, on by default), handed to
  every round's `World` as a `BumperPlan`: one more bumper allowed per round of the match, up to
  `BUMPER_CAP`. `collideBumper` in `sim.ts` is the whole pop: the bounce reversed and the bumper's
  fixed kick added along the normal, capped at `MAX_SPEED`; arriving slower than `BUMPER_MIN_POP`
  is a graze that only slides off. Pops are server-side only — prediction never collides with
  them, so they arrive as corrections like any other bump — and they never set `pusher`: the
  credit for a fall stays with the last body that earned it. The closing ring abandons bumpers
  outside it, and bots steer around them and never dash through one.
- **The server picks the fall, the client draws it.** `World.fallOut` chooses an `OutVariant` from the
  injected RNG and puts it on the `ko` event, so every client draws the same way out; the client never
  rolls its own. The sequences run `OUT_MS` on the client's clock, in a frame at the point the body went
  out (`client/src/outs.ts`). The round waits `KO_BEAT_MS` after the last body falls before it is called
  over, so the fall is actually seen; the ring keeps stepping during the beat.
- **Bots play by the rules.** They steer and dash like anyone, keep off the rim when they can (by
  `BOT_EDGE_MARGIN`, clamped to `BOT_EDGE_SHARE` of the ring so a closing ring still leaves them
  somewhere safe to charge from), and each carries a small fixed angle (from its id) so two head-on
  charges glance off instead of deadlocking in a small ring.
- **A human joining mid-match beats a bot to a seat.** The newcomer watches the round on, and
  `promote` seats them for the next one with no knockouts yet; when every seat is taken, `makeRoom`
  shoves the last bot out — body and all — so the seat is the newcomer's. If that leaves one body in
  the ring the round is decided on the spot, like a player leaving. A watcher never evicts anyone,
  and a full table of humans keeps every seat: the newcomer waits it out, watching.
- **No round lasts for ever, and no round needs a clock.** The ring closes after `GRACE_MS` down to
  `MIN_RING_R`, which sits under `CRUSH_RING_R`: below that two bodies can no longer both fit inside
  it, so `collideBodies` forces them together and one of them has to fall. That is what decides
  every round. `MAX_ROUND_MS` is a crash-guard against a future change to the ring, never reached in
  play. When the ring does close so far that the last two go out together, the one nearer the middle
  takes the round (`innermost` in `game.ts`), so a round is never left winless.
- **Tuning lives in `constants.ts`.**
- **Decoration goes first.** Sweat, flashes in the crowd and the rocking walk are only for `lively`
  screens (base's `decorated`): not one that had to step its picture down, nor a player who asked for
  less motion.
- **No binary assets.** Art is canvas code, sound is WebAudio, icons are generated.
- **One drawing, its looks in `art.ts`.** `scene()` in `play.ts` is the only place a frame
  changes anything (footprints pressed, a flash fading, the noise of a fall); the `Renderer` only
  draws the `Scene` it is handed. The ring's numbers are `arenaLook` in `art.ts`, and
  `gl/renderer.ts` goes by them. A body, a bumper and a power-up are parts and a pure function
  saying where each goes (`bodyLayout`, `bumperLook`, `powerLook`): the GPU bakes each part once
  and puts it there, and `drawBody`, `drawBumper` and `drawPower` lay the same parts with 2D for
  the falls and the join page. A new look goes in `art.ts` as a part and where it goes, never in
  `gl/renderer.ts` alone. In play a part only moves: anything that turns, bends or changes shape
  every frame is a 2D painting the slow screen pays for (the falls are, for now).

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Add a method on `Game` that checks who and which phase.
3. Dispatch it in the `own` handler in `server/src/index.ts`. If it is sent many times a second,
   add it to the `busy` list that skips `sync()`.
4. Send it from the client with `send()`.
5. Test it in `tests/protocol.test.ts` and `tests/game.test.ts`.

## Testing

`npm test && npm run typecheck` must pass. For a live check use private ports, never 8099 or
5182 (someone may be playing there):

```sh
npm run build && PORT=8199 npx tsx server/src/index.ts   # serves the built client too
node scripts/smoke.mjs ws://localhost:8199 3             # 3 socket players and a bot, through one round
# or with hot reload: npx vite --port 5199, then open http://localhost:5199/?ws=ws://localhost:8199
```

Netcode changes are judged on a pretend slow line, in a real browser, twice:

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18099 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/lagcheck.mjs 'http://localhost:18099/?lag=125&jitter=20' 120
node scripts/lagcheck.mjs 'http://localhost:18099/?lag=125&jitter=20&stall=300' 120
```

It steers a body among bots and fails when the body was put back more than six times a minute.
Its headless Chrome has a GPU in software, and the run fails if the page said it could not draw;
`SHOT=file.png` takes a picture. On a real screen the heartbeat (DEBUG on) says the draw calls, how
long our own frame took (`js`), and what a fall costs to paint and hand over (`falls … ms`).

Restart the server between runs. `KNOCKBACK=middle node scripts/lagcheck.mjs …` picks the host's
rule in the lobby first, so a knockback mode can be judged on the slow line too.
`tests/predict.test.ts` carries the body forward across a slow line. `?debug` puts the ring as the
page sees it on `window.shove`; `shove.net` counts how often the body was put right and how far
behind the snapshots are.

Commit in small conventional commits: `feat(sumo): …`, `fix(sumo): …`.
