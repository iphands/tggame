# Notes for agents working on Snow Dodge

The party-game skeleton (roster, host, seat tokens, lobby, keyed DOM screens, the GPU drawing) comes
from `sumo/`; the stamped commands and the replaying predictor come from `hilderbeast/`. Shared code
is imported from `@tggame/base`. Read `README.md` for the rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: the court, the squeeze, bodies, scooping, dives, catches, flights, the hold, the match, bots, teams |
| `shared/src/sim.ts` | rules both sides run: `applyCmd` (what a command does), `stepMover` (one tick of a body), `boxOf` (where a body may stand), `aimThrow`, `ballAt`, `landsOn`, `catchable`, `placeIn`, `startSpots` |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one round: bodies, balls in the air, landings (hit, catch, miss), held landings, jail and freeing |
| `server/src/game.ts` | `Game extends Roster`: teams and balancing, stamped lines, `heard`, rounds, the match, views, per-player snapshots |
| `server/src/bots.ts` | `botThink`: notice a ball after a human-like delay, dodge or catch it, pack, wind up, lead a target; also plays a dropped human's body |
| `server/src/index.ts` | the `serveParty` wiring (the commands are busy), the tick loop and `broadcast()` |
| `client/src/predict.ts` | `Predictor`: our body replayed from the newest snapshot through the stamped commands since; tells of our own throw the moment it is predicted |
| `client/src/live.ts` | the round as the page knows it: the snapshot buffer, the balls, our predicted throws until the server's word replaces them |
| `client/src/input.ts` | the thumb stick on your own ground, a touch on theirs to wind up and throw, keys; reads the turned screen and hands back the world |
| `client/src/screens/play.ts` | the camera (turned so your side is nearest), which clock each ball is drawn by, the heartbeat, the HUD, `scene()`, the lag run's `window.snowdodge` |
| `client/src/scene.ts` | what a frame is (`Scene`, in view units: the world turned) and `turn`/`unturn` |
| `client/src/gl/renderer.ts` | the court and everything on it, drawn by the GPU on base's `gl/stage.ts` |
| `client/src/ground.ts` | what the court lies on, one picture painted once a round (packed snow, the bank, the pines); nothing on it is a rule |
| `client/src/art.ts` | colours, the court's numbers, and the kid's parts and where they go (`kidLayout`) |

## Rules that must hold

- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`: time comes
  from `step(dtMs)`, chance from the injected RNG. Tests drive them directly.
- **The server owns the result.** A client sends `in`, `dive`, `catch`, `wind` and `throw`, each
  stamped, and nothing else during play. Hits, catches, jail and freeing are the server's events
  (`h`, `c`, `l`), and the page only flashes them when they come.
- **Change the physics in `shared/src/sim.ts` only.** The server and the predictor both run it, tick
  for tick. Bodies never touch each other, so nothing but a landing can surprise the prediction.
- **The countdown is counted in whole ticks** (`countLeft`), so the page knows exactly on which tick
  the round goes live (`cd` in the snapshot is whole ticks of it). Throws, dives and catches do
  nothing before then; walking, scooping and winding up do.
- **A ball is sent once** (`['b', …]`), with the owner's command `seq`, and never as a position.
  A page that (re)joins gets every ball in the air in its next snapshot (`balls`, via `fresh`).
  Our own throw is drawn from the prediction under `-seq` and replaced by the server's when it comes;
  if the server has done that command (`ack`) and said nothing, the throw never happened there and
  the drawn ball goes.
- **Which clock a ball is drawn by** (`ballTick` in `play.ts`): one coming at our side, while we are
  on the court, by our own predicted tick; ours from our moment, stretched by how far ahead of the
  others we are drawn; every other by the others' (interpolated) tick. Do not draw them all on one
  clock: either our dodges or our hits would look wrong.
- **Rule 8, how this game judges by what the player saw:** a landing on a connected human waits
  until the server has a command of theirs stamped *after* the landing tick (`Game.heard`,
  `World.heard`), at most `HOLD_CAP_MS` (300 ms). Stamps never go down and the socket keeps order,
  so after that nothing of theirs that could change the landing is still on the way. A catch that
  arrives late but was stamped in time for a held landing is a catch (`World.lateCatch`). Late
  *moves* are done at once, as in every game here (rule 5); the hold does not rewind them. Bots
  and dropped players are never waited for. The page says where its stick is every
  `HEARTBEAT_MS` (100 ms) while on the court, so a steady line seldom waits.
- **A catch needs the ball right on you** (`CATCH_R`, inside the splash `HIT_R + BODY_R`) and
  drops what you held. Catches end rounds fast, so they must stay hard: bots try one only now and
  then (`BOT_CATCH_CHANCE`), with loose timing.
- **Bots are no quicker than a player a trip away.** They notice each ball after `BOT_REACT_MS`.
  Without that they dodge everything, and rounds never end.
- **Even sides.** `balance()` lets a bot go from the bigger side or adds one to the smaller,
  before every round. Seat players only through `unseated`, `promote` and `reseat`: a watcher is
  never dealt in.
- **No round lasts for ever.** The back lines creep in after `SQUEEZE_AFTER_MS`; `MAX_ROUND_MS`
  is a guard, given to the side with more left on the court.
- **Decoration goes first.** Snowfall, breath and kicked-up snow are motes in `Scene`, wanted only while
  `lively` (base's `decorated`): a screen that had to step its picture down, or a player who asked for
  less motion, gets none. No rule and no marker may ever be drawn as one.
- **No binary assets.** Art is canvas code, sound is WebAudio, icons are generated.

Tuning lives in `constants.ts`. When changing flights, catches or bot skill,
measure how long bot-only rounds last (2, 4, 8 and 16 bots) before and after. At the time of
writing the medians were about 8, 25, 31 and 48 seconds, with a hit for every 15 to 20 throws.

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Add a method on `Game` that checks who and which phase (a body command goes through `Game.command`
   and `applyCmd`, stamped).
3. Dispatch it in the `own` handler in `server/src/index.ts`, and add it to `busy` if it changes
   nothing the state carries.
4. Send it from the client with `send()` (a command: through `act()` in `play.ts`, so it is stamped).
5. Test it in `tests/protocol.test.ts` and `tests/game.test.ts`.

## Testing

`npm test && npm run typecheck` must pass. `tests/predict.test.ts` plays a real `Game` and the real
`Predictor` across base's pretend line: no corrections on a steady line, a throw drawn on the very
flight the server gives it, and a catch in time that holds up through a stall.

For a live check use private ports, never 8100 or 5183 (someone may be playing there):

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18100 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/smoke.mjs ws://localhost:18100 3          # 3 socket players and a bot, through a round
node scripts/lagcheck.mjs 'http://localhost:18100/?lag=125&jitter=20' 120 7
node scripts/lagcheck.mjs 'http://localhost:18100/?lag=125&jitter=20&stall=300' 120 7
```

The lag run plays one side of a 4v4 (7 bots) in headless Chrome. It dodges, catches now and
then, packs, wanders and throws. It fails when the kid was put right more than six times a minute
(with stalls: by more than a body's width, or cut at all), or when a catch made in time on its screen was
judged a hit. Restart the server between runs; stop it with `./scripts/kill-test-leftovers.sh`.
`?debug` puts the page's view on `window.snowdodge`; `?net=1` shows the lead, corrections and
catches.

Commit in small conventional commits: `feat(snowdodge): …`, `fix(snowdodge): …`.
