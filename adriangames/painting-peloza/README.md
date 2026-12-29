# Painting Palooza

Paint the nails on beautiful hands. Two flat-lay hands, ten nails, freehand brush —
calm, alone, and everything stays on your device.

## Quick start

```sh
npm install
npm run dev        # server on :8105, client on :5201
```

Open `http://localhost:5201` (or `http://<your-LAN-ip>:5201` from a phone on the same Wi-Fi).

| Command | What it does |
|---|---|
| `npm run dev` | server (`tsx watch`) + Vite client with hot reload |
| `npm run build && npm start` | production: one Node process serves the client on `PORT` (default 8105) |
| `npm test` | unit tests (strokes and nail geometry) |
| `npm run typecheck` | client and server type checks |

Environment: `PORT` (8105), `STATIC_DIR` (`client/dist`).

## How it plays

- **Straight to the nails.** No start screen or menu to click through; the left hand opens ready to paint.
- **Two hands.** Left Hand and Right Hand, one at a time, five nails each. Switch
  with the buttons above the palette. Each hand saves separately.
- **Shape and length.** **Shape** offers Almond, Square, Oval and Stiletto; **Length**
  offers Short, Medium and Long. All twelve are painted pictures in the same style;
  changing one never moves the hand, and each hand remembers its own choices.
- **Freehand.** Drag or tap to paint inside a nail, with a colour palette, any colour
  from the picker, and a brush size. Paint never lands on skin or cloth — strokes are
  clipped to the current nail shape. The **eraser** wipes paint only.
- **Zoom.** By default you see one nail close up. **−** and **+** jump between seven
  steps, from the whole hand right down to a single nail. **← Prev** / **Next →**
  step through nails without changing the zoom. Painting never switches which nail
  you are on.
- **Stencils.** The ✂️ button opens a menu: butterfly, dots, stripes, heart and star.
  Pick a stencil and a colour, then tap a nail — the pattern is clipped to that nail's
  current shape.
- **French tips.** One switch turns pale French tips on or off on all ten nails at
  once, following the natural curved tip of the hand picture, on top of whatever
  colour you painted, with the nail's natural shine still on top.
- **Undo / Redo / Clear.** Clear asks twice. **Save picture** downloads the hand
  with your painting, tips and shine as a PNG.
- **Saving.** Each hand's painting is kept in the browser as a list of strokes,
  auto-saved as you paint. Its shape and length are saved too. Nothing is sent anywhere.

## How it is built

| Path | What |
|---|---|
| `shared/src/surfaces.ts` | the two hand plates and where each nail is on them |
| `shared/src/nailContours.ts` | exact traced outlines of the original (Almond / Medium) nails, generated from the artwork |
| `shared/src/nailStyles.ts` | the same for the eleven other styles, with their tips and smile lines; generated too |
| `shared/src/nailArt.ts` | which pictures and outline a nail has in a given style, on either hand |
| `shared/src/tipProfile.ts` | the curved smile line of the lighter tip in the artwork |
| `shared/src/nails.ts` | the shapes and lengths on offer, and each nail's own frame |
| `shared/src/ops.ts` | a painting as strokes, and saved text cleaned on the way back in |
| `client/src/nailRenderer.ts` | French tips and stencils: all that is drawn on a nail in code |
| `client/src/paint.ts` | base, paint, tip and gloss layers; gestures, exact clips and replay |
| `client/src/screens/paintScreen.ts` | one hand, Left / Right switch, Shape, Length and French tip switches (opens straight away) |
| `client/src/store.ts` | what is kept in `localStorage`, under `pz-…` keys |
| `scripts/make-nail-assets.py` | traces the original nails and lifts the shine out of the hand picture |
| `scripts/make-nail-styles.py` | makes the eleven other styles: guides for the image model, then art, shine and outlines |
| `client/public/plates/` | the two hand pictures and the shine; `nails/` has the painted styles (see the exception in `AGENTS.md`) |
| `server/src/index.ts` | hands out the page and answers `/health`; no game state |

What the browser keeps: `pz-nails-left`, `pz-nails-right` (stroke lists),
`pz-shape-nails-left`, `pz-shape-nails-right`, `pz-length-nails-left`,
`pz-length-nails-right`, `pz-french`, and `pz-muted`.

## Later

- A phone case to paint and put stickers on.
- A room designer: paint the rooms of a house.
