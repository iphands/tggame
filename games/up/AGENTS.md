# Notes for agents: Purrpendicular (`games/up`)

Read the root `AGENTS.md` first. `games/snack` is the game this one's plumbing was modelled on.

- **What runs where**: `shared/src/sim.ts` is how a cat moves, run by the server (`server/src/world.ts`)
  and by the page for its own cat (`client/src/predict.ts`). Pure: no clock, no chance. A tick goes in
  one order on both: `setDeck`, the commands due (`applyCmd`), `stepCat`. Change the order in one and
  every cat is put right all the time.
- **Heights** go up (`h`, `heightOf`), the simulation's `y` goes down. A cat's `x`, `y` is its top
  left; its feet are at `y + PHYS.playerH`. Movement tuning is base's `PHYS`, shared with arena and
  runner: do not change it for this game, add to `CLIMB`.
- **The tower is data**: rows of ledges and things in `shared/src/layouts.ts`, built by
  `shared/src/tower.ts` from three numbers (`StateView.tower`, one layout a zone). Whatever moves is a
  function of the tick and is never sent; crumbled biscuits, ropes and taken parcels are, in every
  snapshot (`crumbs`, `ropes`, `gone`). `tests/tower.test.ts` climbs every layout from every ledge
  with `climb.ts`, so one that cannot be climbed fails there. Bots climb with the same code.
- **Cats pass through each other**, on purpose: a rival in our prediction would only make it wrong.
  On a steady line of any length the prediction is exact, and `tests/predict.test.ts` demands nought
  corrections. If that test fails, something the two ends do differs; do not loosen it.
- **After the first is up** the phase stays `play` (`StateView.tops`: who is there, in order; `Game.lastCall`).
  The round is over when no person is left climbing (whoever is away or idle for `AWAY_MS` does not count), `LAST_CALL_MS` after the first person got there, or when
  the clock runs out. A cat at the top is stunned without end, so the prediction needs to know nothing about
  it; its page looks at somebody still climbing (`toFollow`, and `mineOn()` for "is this screen about our cat").
- **Parcels** help whoever is behind (`unwrap` in `server/src/world.ts`), by rank. From the last call on (`World.called`)
  they go over to `LIFT`, by height (`liftOf`): all of the way for the lowest person still climbing, less for those above.
- **Who wins** is the first cat the server sees standing on the top ledge. A cat is ahead of the
  server by its lead whatever its line, and its commands are done on the ticks it named, so a slow
  line costs nothing here.
- **Boops** are the server's. The page sends the tick it was showing the others at (`seen`), and the
  server looks for a nose where everybody was then, at most `SEEN_CAP` ticks (330 ms) back. So on a
  slow line you hit what you saw, and whoever is booped may already have jumped on their own screen.
  Being booped cannot be predicted: it counts as a hit (`net.hits`), not as a correction.
- **Obstacles and power-ups are predicted**, all of them, being functions of the tick and the cat. What a
  parcel holds is the server's word. The page plays its own cat's effects from the prediction (`did`)
  and ignores the server's copy, except for boops and parcels.
- **Drawing**: ledges are drawn at our own cat's tick, since it stands on them; others are a little in
  the past, and are shifted along with a moving ledge they stand on (`on` in a `CatSnap`).
- Checks: `node scripts/smoke.mjs ws://localhost:18103`, and `scripts/lagcheck.mjs` as the root
  notes say (with `?debug` the page has `window.up.look`, whose `b` is what to press to climb).
- **The ending** (`phase` "over", `snap.out` ticks in) is only drawn: nothing in it is simulated. It lands
  on each page's own cat, so everybody sees the glass find them.
- **The atlas is one 2048 square.** A cat is 11 pictures; `CAT_PIXELS` in `gl/renderer.ts` shares out what
  all cats may take, and two are drawn a frame, ahead of time, so nobody's first jump stutters. Add poses
  or raise sharpness with sixteen different cats on the screen, not one.
- **The pets** are friends of the house: draw them with base's `client/pals.ts` and nothing else.
