# Notes for agents working on Midnight Snack

The skeleton (roster, lobby, screens, GPU drawing, stamped commands, replaying predictor) follows
`fleas/` and `snowdodge/`. Shared code is imported from `@tggame/base`. Read `README.md` for the rules.

## Layout

| Path | What |
|---|---|
| `shared/src/constants.ts` | every tunable number: mice, things to carry, noise, the light, the clock, the vacuum, the two animals, the match, bots |
| `shared/src/houses.ts` | the five nights as data: furniture, outlines, rings, boards, and the plan the two follow, beat by beat |
| `shared/src/sim.ts` | rules both sides run: `applyCmd`, `stepMouse`, `stepItem`, `vacuum`, `lightAt`, `chimeAt` |
| `shared/src/nav.ts` | the way round the furniture: the animals, bots, and the dotted trail |
| `shared/src/protocol.ts`, `types.ts` | messages and views |
| `server/src/world.ts` | one night: the crew, noise, light, doors, and `stepPet`, which plays the beats |
| `server/src/game.ts` | `Game extends Roster`: stamped lines, nights, lives, results, per-player snapshots |
| `server/src/bots.ts` | bot mice, and the mice of humans who dropped off |
| `client/src/predict.ts` | `Predictor`: our mouse and what it holds, replayed from the newest snapshot |
| `client/src/live.ts` | the night as the page knows it: the snapshot buffer, events held until the others are drawn at them |
| `client/src/screens/play.ts` | camera, sending, buttons, checklist and hints, `scene()`, the lag run's `window.snack` (with `?debug`) |
| `client/src/scene.ts`, `gl/renderer.ts` | what a frame is, and drawing it on base's `gl/stage.ts` |
| `client/src/room.ts` | the room of each night, painted once as one picture: floors, rugs, furniture and clutter (`DECOR`) |
| `client/src/gl/light.ts` | the lightmap: night, moon, candles, fridge, mice, and the landing light with its shadows |
| `client/src/lively.ts` | squash and stretch, ears and blinks: springs that say nothing about the game |
| `client/src/art.ts` | mice, things, prizes, as canvas code; Jean Ralphio and Obie are `base/src/client/pals.ts` |

## Rules that must hold

- **Nobody plays Jean Ralphio or Obie, and they are friends.** The players are the mice, all on one side.
- **They are real pets, drawn from life** (see `fleas/AGENTS.md`). Jean Ralphio is he; give Obie no pronoun.
- **They never fail by themselves.** Whatever goes wrong is something the crew did not do in time. A new
  beat must wait for the crew, show its need in the bubble (`need`), and say it in `hintFor`.
- **Nothing needs the whole of a small crew** (`needOf`, `padNeed`, `heaveNeed`): one player may be away.
- **A signal ring counts only mice standing (or on tiptoe) in it;** a door ring counts anybody.
- **`Game` and `World` are pure.** No sockets, timers, `Date.now()` or `Math.random()`.
- **Change movement in `shared/src/sim.ts` only.** The server and the predictor both run it, in the same
  order: commands, things carried, the mouse, the vacuum. Houses are data on both sides and never sent.
- **The light is judged by `v`** (rule 8): the tick the player's screen was drawing the others at, on every
  command, at most `SEEN_CAP_TICKS` (400 ms) behind. The page says it every `HEARTBEAT_MS`.
- **The cage always opens by itself,** so nobody is ever out. Its time counts from when the light goes off, and
  only then can a friend open it. Going in and coming out are news: not `net.corrections`.
- **A mouse carrying with others is a guess;** it counts as `net.shared`, never as `net.corrections`.
- **Paint as if every lamp were on;** the lightmap makes it dark. Whatever must be found in the dark (a thing,
  an outline, a ring, cheese) gets a `glow` in `light.ts`; what is a sign and not a thing is drawn after `lay`.
- **Nobody can hide in a shadow** (`caughtAt` does not ask where you are), so a shadow is never black.
- **Paint nothing big afresh each frame:** a TV cannot. The room is one texture a night, the lightmap a quarter
  of the page (an eighth, and not softened, once `trim` says the screen is struggling).
- **Nobody trembles while the light is on.** The look of a mouse must not say it moved: `strain` stops, and only `gait` moves legs.
- **Seat players only through `unseated`, `promote` and `reseat`.** A watcher never has a mouse.
- **No binary assets.** Art is canvas code, sound is WebAudio, icons are generated.

## A new house

Add a draft to `houses.ts`, its prize to `art.ts`, and its floors, rugs and windows to `DECOR` in `room.ts` (no rug under
a squeaky board: they look alike). `tests/houses.test.ts` walks every thing to its
outline, every mouse to the cheese and both animals through their plan. The bots in `tests/game.test.ts`
must get it home; look at how long that takes and how loud it gets before choosing `ms`. Bots alone
should have about a third of the night left. On **med** they should lose the last night about as often as they win
it and hardly ever lose the first; what nobody could have prevented must stay cheap (`CREAK_OUT`: until the prize
is down the two step lightly).

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts`.
2. Handle it in `applyCmd` (a mouse's command), or as a method on `Game`.
3. Dispatch it in `server/src/index.ts`, and send it through `act()` in `play.ts` so it is stamped.
4. Test it in `tests/protocol.test.ts` and `tests/world.test.ts`.

## Testing

`npm test && npm run typecheck` must pass. `tests/predict.test.ts` plays a real `Game` and the real
`Predictor` across base's pretend line.

For a live check use private ports, never 8102 or 5185 (someone may be playing there):

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18102 STATIC_DIR=<scratch> TRUST_CLIENT_PING=1 npx tsx server/src/index.ts
node scripts/smoke.mjs ws://localhost:18102 3
node scripts/lagcheck.mjs 'http://localhost:18102/?lag=125&jitter=20' 60 5
node scripts/lagcheck.mjs 'http://localhost:18102/?lag=125&jitter=20&stall=300' 60 5
```

It fails when our mouse was put right more than six times a minute (with stalls: by more than two mice's
width, or cut at all). Use a server for each run; stop them with `./scripts/kill-test-leftovers.sh`.

Commit in small conventional commits: `feat(snack): …`, `fix(snack): …`.
