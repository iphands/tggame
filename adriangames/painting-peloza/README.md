# Painting Peloza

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

- **Two hands.** Left Hand and Right Hand, one at a time, five nails each. Switch
  with the buttons above the palette. Each hand saves separately.
- **Freehand.** Drag to paint inside a nail, with a colour palette, any colour from
  the picker, and a brush size. Paint never lands on skin or cloth — strokes are
  clipped to the nail. The **eraser** wipes paint only.
- **Zoom.** By default you see one nail close up. Tap another nail to zoom to it, use
  **Prev nail** / **Next nail** to step through them, or tap **Whole hand** to see
  everything at once, and **Nail** to zoom back in.
- **Stencils.** The ✂️ button opens a menu: French tip, butterfly, dots, stripes,
  heart and star. Pick a stencil and a colour, then tap a nail — the pattern is
  clipped to that nail's exact shape.
- **Undo / Redo / Clear.** Clear asks twice. **Save picture** downloads the hand
  with your painting as a PNG.
- **Saving.** Each hand's painting is kept in the browser as a list of strokes,
  auto-saved as you paint. Nothing is sent anywhere.

## How it is built

| Path | What |
|---|---|
| `shared/src/surfaces.ts` | the two hand plates and their nail centres |
| `shared/src/ops.ts` | a painting as strokes, and saved text cleaned on the way back in |
| `client/src/paint.ts` | plate picture + paint layer masked to the drawn nails; gestures and replay |
| `client/src/screens/` | `home`, `paintScreen` (one hand, Left / Right switch) |
| `client/src/store.ts` | what is kept in `localStorage`, under `pz-…` keys |
| `client/public/plates/` | the two generated hand pictures and their pixel masks (see the exception in `AGENTS.md`) |
| `server/src/index.ts` | hands out the page and answers `/health`; no game state |

What the browser keeps: `pz-nails-left`, `pz-nails-right` (stroke lists), `pz-muted`.

## Later

- A phone case to paint and put stickers on.
- A room designer: paint the rooms of a house.
