# AGENTS.md: Hair Hut (`hair-hut/`)

A calm, single-player haircut salon toy. The server only serves the page and `/health`; everything
else lives in the browser. Read `README.md` for how it plays.

## Commands

```sh
npm run dev         # server :8106 (tsx watch) + Vite :5202
npm test            # vitest, no server needed
npm run typecheck   # tsc for client+shared, then server+shared
npm run build       # tsc server → dist/, vite client → client/dist/
```

Before calling a change done: `npm test && npm run typecheck` and `npm run build`.

**Do not test on 8106/5202.** For a private check, build the client to a scratch directory and
start a server on a `PORT=18xxx`; stop it by its pid, never with `pkill`. For showing Adrian, use
the 8880–8889 dev snippet in `../AGENTS.md` and send the link only once `/health` answers.

## Rules that must hold

- **Nothing leaves the device.** No socket, upload, analytics or game state on the server.
- **Calm and unlimited.** No timers, scores, penalties, countdowns or unlocks. Free play and
  switching customers are the whole loop; there are no customer requests.
- **One finger means one thing.** A drag on the hair cuts with scissors, brushes with the brush, or
  drags dye onto local locks and crown sections. Tools, stations and style choices are buttons; dye
  bottles select a colour rather than applying it immediately. No long-press, double-tap, pinch or
  pan gestures.
- **The style machine applies immediately.** Picking a style or using its arrows applies a fresh full
  style and leaves Scissors ready. It replaces the previous cut while preserving colour and wash/dry
  state; later length changes happen through scissors.
- **Separate stations.** Washing makes hair clean and wet; drying makes it dry again. They are not
  timers and do not happen automatically.
- **The colour wheel makes colour.** Preset bottles select a dye; Mix + + opens the wheel and Use
  this colour selects the custom dye. Hair is dyed only by dragging local sections on the canvas.
- **Saved text is checked.** `decodeHair` in `shared/src/salon.ts` accepts only sane hair state;
  storage keys are `hh-…` so they never collide with another game.
- **`shared/` is pure**: no DOM, no `Date.now()`, no `Math.random()`. Server and shared files use
  `.js` suffixes for relative imports; client files use extensionless imports.
- **No binary assets.** Art is CSS, SVG and canvas. Do not add image or audio files without
  Adrian's say-so.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious members,
`// ---- section` dividers. British spelling ("colour") in code and words alike. Conventional
commits scoped `feat(hair-hut): …`, `fix(hair-hut): …`, small logical units, straight to `main`.

## Shared code

Import from `@tggame/base/…` (`client/storage`, `client/dom`, `client/canvas`, `client/noZoom`,
`client/gameNight`) rather than rewriting. Pointer handling and the salon's hair rules stay here;
they are this game's own.
