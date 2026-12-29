# AGENTS.md: Painting Palooza (`painting-peloza/`)

The game is called Painting **Palooza**. Only the folder, the address and the commit scope keep the old misspelling, `painting-peloza`.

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
  double-tap gestures, no pinch or pan — zoom and nail focus are buttons only. Seven
  discrete zoom steps span the whole plate and a close-up nail (`−` / `+`),
  starting at the closest step; each step moves evenly in scale and
  slides the centre toward the focused nail. Prev / Next change the focused nail
  without changing zoom. Painting never auto-switches the focused nail.
- **Every style is a painting, never code.** Almond / Medium is the plate itself; the other
  eleven are painted nails (`plates/nails/<shape>-<length>.webp`) laid over it. Never draw,
  stretch or smear a nail in the browser: that is what they used to be, and it looked awful
  beside the one real picture. A new shape or length means new art (below).
- **Paint lands only on nails, pixel for pixel.** Every style clips to outlines traced from
  its own art: `shared/src/nailContours.ts` for the original, `shared/src/nailStyles.ts` for
  the rest, both generated. They are `Path2D` clips rasterised at the
  paint canvas's full 2× backing resolution, with `isPointInPath` hit-testing; never use
  repeated `destination-in` after every stroke segment (it erodes antialiased edges).
  The eraser wipes only the paint layer. If the plate changes, regenerate the contours.
- **Shine stays above the paint.** `plates/gloss-left.png` is the original's specular streak
  in white with alpha, and each style has its own `-gloss.webp`; the `gloss` canvas is
  composited last (above paint and French tips, and in downloads). The style pictures have
  the streak taken out, so they look flat on their own. The right hand mirrors them all.
- **A style changes all at once.** `loadArt` keeps the old nails, clips, tips and shine up
  until every picture of the new style is there, then `renderArt` swaps them together.
- **French tips are one look for all ten nails.** `pz-french` is a single global boolean
  drawn above paint and below gloss (`tctx` in `paint.ts`), switched in `paintScreen.ts`
  without replaying strokes. `drawFrenchTip` follows the smile line painted on that very
  nail (`TIP_PROFILE` for the original, `smile` in `nailStyles.ts` for the rest). Legacy `'french'` stencil ops stay valid in
  `decodeOps` so saved paintings do not lose their tips.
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
  `pz-length-nails-right`); `pz-french` is shared by all ten nails.

## Exception: the hand pictures

The repo's no-binary-assets rule is bent here, with Adrian's say-so: the two hand plates
in `client/public/plates/` are generated PNGs (Qwen Image 2.1 via the `hands-image`
skill, seeds recorded in the sidecars in `/tmp/opencode/peloza-mockups/raw/`), not
code-drawn art. `left.png` is seed 1673772294; `right.png` is the same picture mirrored.
`shared/src/surfaces.ts` keeps nail centres and stable geometry for the zoom focus,
stencils and tips.

The eleven other styles in `plates/nails/` are from the same model, and
`scripts/make-nail-styles.py` says how: it draws a guide of the exact nails on the original
hand, the model repaints the guide (reference editing, so the server needs its vision
projector), and the script keeps only the nails and fingertips. To redo one:

1. `python3 scripts/make-nail-styles.py guides` (needs numpy, scipy, contourpy, Pillow).
2. Paint it with the command at the top of the script, into `tmp/nailart/raw/`.
3. Put the seed in `PICKS`, run it again with `build`, and **look** at `tmp/nailart/looks.png`.
   "moved" in its output is how far, at most, the painted outline is from the guide: over about 12 px
   the model has changed the shape. It likes to lengthen short nails until they hide the
   fingertip; the prompt for those says so at length for that reason.
   Where it would not listen (Almond / Short), `RESET` shrinks its nails and sets them on the fingertips of
   Oval / Short; `retouch` mends one slip on Stiletto / Short's thumb. Both belong to the seeds in `PICKS`:
   with a new seed, look whether they are still wanted.
4. `npm test` checks that every style has its art and its own outlines.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious members,
`// ---- section` dividers. British spelling ("colour") in code and words alike.
Conventional commits scoped like the rest of the repo (`feat(painting-peloza): …`,
`fix(painting-peloza): …`), small logical units, tree green at every commit.

## Shared code

Import from `@tggame/base/…` (`client/storage`, `client/audio`, `client/dom`,
`client/download`, `client/fx`) rather than rewriting. The pointer handling stays here:
it is this game's, not base's.
