# AGENTS.md: Painting Peloza (`painting-peloza/`)

A calm, single-player nail-painting toy. The server only serves the page and `/health`;
everything else lives in the browser. Read `README.md` for how it plays.

## Commands

```sh
npm run dev         # server :8105 (tsx watch) + Vite :5201
npm test            # vitest, no server needed
npm run typecheck   # tsc for client+shared, then server+shared
npm run build       # tsc server → dist/, vite client → client/dist/
```

Before calling a change done: `npm test && npm run typecheck`.

**Do not test on 8105/5201.** Build the client to a scratch directory and start a
private server on a `PORT=18xxx`, stopping it by the pid that owns the port
(never `pkill` by name). For showing Adrian, use the 8880–8889 dev snippet in
`../AGENTS.md` and only send the link once `/health` answers.

## Rules that must hold

- **Nothing leaves the device.** No socket, no upload, no analytics. `server/src/index.ts`
  stays a dozen lines.
- **Nails only, for now.** Phone case and rooms are in the README's "Later" list; do not
  build hooks for them.
- **One finger means one thing.** A drag paints; tools are buttons. No long-press or
  double-tap gestures, no pinch or pan — zoom is a button or a tap on a nail. By default
  the view is zoomed onto a nail (`PlateCanvas.setZoom`); "Whole hand" zooms back out.
- **Paint lands only on nails.** Default Almond / Medium uses the original pixel masks
  (`plates/mask-*.png`, white nails on transparency). Other shapes and lengths use the
  shared vector paths in `shared/src/nails.ts` for both the visible nail and its mask.
  Taps are hit-tested against the current mask and every stroke is composited through
  it (`destination-in`), so paint can never leave the drawn nail beds. The eraser wipes
  only the paint layer. If a plate or its geometry changes, keep art and mask in sync.
- **The painting is strokes, never a picture.** A hand is a plate image; what the player
  did is a stroke list in `shared/src/ops.ts`, replayed from scratch on undo or load.
  Saved text is decoded through `decodeOps`, which drops anything odd.
- **Calm.** No timers, no scores, no penalties, no unlocks. Sounds are soft WebAudio,
  throttled, with a mute switch.
- **`shared/` is pure and dependency-free**: no DOM, no `Date.now()`, no `Math.random()`.
  Server and shared files import with a `.js` suffix, client files without.
- **Storage keys are `pz-…`** so they never collide with another game on the shared page.
  Each hand saves its painting and style separately (`pz-nails-left`, `pz-nails-right`,
  `pz-shape-nails-left`, `pz-shape-nails-right`, `pz-length-nails-left`,
  `pz-length-nails-right`).

## Exception: the hand pictures

The repo's no-binary-assets rule is bent here, with Adrian's say-so: the two hand plates
in `client/public/plates/` are generated PNGs (Qwen Image 2.1 via the `hands-image`
skill, seeds recorded in the sidecars in `/tmp/opencode/peloza-mockups/raw/`), not
code-drawn art. `left.png` is seed 1673772294; `right.png` is the same picture mirrored.
The original masks are generated from the same pictures by colour-segmenting the nails
(pale pink beds plus white tips); `shared/src/surfaces.ts` keeps their nail centres and
stable geometry for the zoom focus. Non-default styles are drawn by
`client/src/nailRenderer.ts` over the unchanged hand picture, with matching vector masks;
there are no generated full-hand shape variants.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious members,
`// ---- section` dividers. British spelling ("colour") in code and words alike.
Conventional commits scoped like the rest of the repo (`feat(painting-peloza): …`,
`fix(painting-peloza): …`), small logical units, tree green at every commit.

## Shared code

Import from `@tggame/base/…` (`client/storage`, `client/audio`, `client/dom`,
`client/download`, `client/fx`) rather than rewriting. The pointer handling stays here:
it is this game's, not base's.
