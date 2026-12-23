# Notes for agents working on Fleas!

The skeleton (roster, lobby, screens, GPU drawing, stamped commands, replaying predictor) follows
`snowdodge/`. Shared code is imported from `@tggame/base`. Read `README.md` for the rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: the animals, the yard, licks, jumps, drinking, the itch, the hose, rounds, bots |
| `shared/src/sim.ts` | rules both sides run: frames (`toWorld`, `toFrame`), `applyPetCmd`/`stepPet`, `applyFleaCmd`/`stepFlea`, `aimJump`, `groomSpot`, `grips` |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one round: the pair, the fleas, fur, itch, hose, and strikes held for each flea |
| `server/src/game.ts` | `Game extends Roster`: who is the pair, stamped lines, rounds, results, per-player snapshots |
| `server/src/bots.ts` | bot fleas and pets, and the bodies of humans who dropped off |
| `client/src/predict.ts` | `Predictor`: our body, pet or flea, replayed from the newest snapshot |
| `client/src/live.ts` | the round as the page knows it: the snapshot buffer, events held until the others are drawn at them |
| `client/src/screens/play.ts` | camera, sending, buttons, HUD and hints, `scene()`, the lag run's `window.fleas` |
| `client/src/scene.ts`, `gl/renderer.ts` | what a frame is, and drawing it on base's `gl/stage.ts` |
| `client/src/art.ts` | the fleas, as canvas code; Jean Ralphio and Obie are `base/src/client/pals.ts` |
| `client/src/yard.ts` | the lawn, the fence and the bushes over it: one picture painted once. A flea's camera comes nearer than it is sharp, so daisies, tufts and the hose are the renderer's |

## Rules that must hold

- **Jean Ralphio and Obie are friends, on one side.** Nothing sets the cat against the dog.
- **They are real pets, drawn from life.** Jean Ralphio (he): long-haired, Maine Coon style, grey and white
  tuxedo; one upper lip white, the other grey, white chin and ruff. Obie: a small, curly, dark grey
  Havanese/Maltese mix, no bigger than the cat. Keep the lip on the right side, and give Obie no pronoun.
- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`.
- **Change the physics in `shared/src/sim.ts` only.** The server and the predictor both run it.
- **A flea lives in a frame** (0 grass, 1 the cat, 2 the dog) at (u, v): u toward the nose, v toward its
  right side. A stick command names the frame it was meant in; one for another frame counts as let go.
  Never predict a flea in yard coordinates: the animal under it is drawn in the past.
- **A strike is settled flea by flea** (rule 8), when that player's `v` (the tick their screen was
  drawing the others at, on every command) reaches it, at most `HOLD_CAP_MS` (350 ms) late. The page
  sends its stick every `HEARTBEAT_MS` (100 ms), so a steady line seldom waits.
- **Being knocked off is news, not a wrong guess:** it is not counted as a correction.
- **The two counters stay different.** Red is run, yellow is hold on. A new attack must be one of them
  or bring its own colour and hint.
- **Seat players only through `unseated`, `promote` and `reseat`.** A watcher is never dealt in.
- **Decoration goes first.** Butterflies, tufts of fur and the bow in the water are only for `lively`
  screens (base's `decorated`).
- **No binary assets.** Art is canvas code, sound is WebAudio, icons are generated.

The round is tuned by `itchCap`: with bots of normal skill, both sides should win some rounds at
every size, with the meter near full at the end. Measure bot-only rounds (7, 10, 13 and 16) before
and after changing drinking, grooming or speeds.

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Handle it in `applyPetCmd` or `applyFleaCmd` (a body command), or as a method on `Game`.
3. Dispatch it in `server/src/index.ts`, and send it through `act()` in `play.ts` so it is stamped.
4. Test it in `tests/protocol.test.ts` and `tests/world.test.ts`.

## Testing

`npm test && npm run typecheck` must pass. `tests/predict.test.ts` plays a real `Game` and the real
`Predictor` across base's pretend line.

For a live check use private ports, never 8101 or 5184 (someone may be playing there):

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18101 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/smoke.mjs ws://localhost:18101 3
node scripts/lagcheck.mjs 'http://localhost:18101/?lag=125&jitter=20' 200 5
node scripts/lagcheck.mjs 'http://localhost:18101/?lag=125&jitter=20&stall=300' 200 5
```

200 seconds is all three rounds: the cat, the dog, and a flea. It fails when our body was put right more
than six times a minute (with stalls: by more than a body's width, or cut at all). Restart the server
between runs; stop it with `./scripts/kill-test-leftovers.sh`.

Commit in small conventional commits: `feat(fleas): …`, `fix(fleas): …`.
