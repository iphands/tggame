# Notes for agents: Purrpendicular (`games/up`)

Read the root `AGENTS.md` first. `games/snack` is the game this one's plumbing was modelled on.

- **What runs where**: `shared/src/sim.ts` is how a cat moves, run by the server (`server/src/world.ts`)
  and by the page for its own cat (`client/src/predict.ts`). Pure: no clock, no chance. A tick goes in
  one order on both: `setDeck`, the commands due (`applyCmd`), `stepCat`. Change the order in one and
  every cat is put right all the time.
- **Heights** go up (`h`, `heightOf`), the simulation's `y` goes down. A cat's `x`, `y` is its top
  left; its feet are at `y + PHYS.playerH`. Movement tuning is base's `PHYS`, shared with arena and
  runner: do not change it for this game, add to `CLIMB`.
- **The tower is data** (`shared/src/tower.ts`). A ledge that moves is a function of the tick and is
  never sent. `build` works out the way up; `tests/sim.test.ts` climbs from every single ledge with
  `climb.ts`, so a layout that cannot be climbed fails there.
- **Cats pass through each other**, on purpose: a rival in our prediction would only make it wrong.
  On a steady line of any length the prediction is exact, and `tests/predict.test.ts` demands nought
  corrections. If that test fails, something the two ends do differs; do not loosen it.
- **Who wins** is the first cat the server sees standing on the top ledge. A cat is ahead of the
  server by its lead whatever its line, and its commands are done on the ticks it named, so a slow
  line costs nothing here.
- **Drawing**: ledges are drawn at our own cat's tick, since it stands on them; others are a little in
  the past, and are shifted along with a moving ledge they stand on (`on` in a `CatSnap`).
- Checks: `node scripts/smoke.mjs ws://localhost:18103`, and `scripts/lagcheck.mjs` as the root
  notes say (with `?debug` the page has `window.up.look`, whose `b` is what to press to climb).
- `game.json` says `hidden` until the game is finished.
