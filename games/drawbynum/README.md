# Draw by Number

Colour a pixel picture one number at a time. Every cell shows a number, every number is a colour:
pick the colour, fill its cells, and the picture appears. There are built-in pictures, a picture
of the day, and any photo can be turned into a picture to colour.

It is played alone. Everything the player does stays in their browser: nothing is sent to the
server, and a photo never leaves the device.

## Quick start

```sh
npm install
npm run dev        # server on :8098, client on :5181
```

Open `http://localhost:5181` (or `http://<your-LAN-ip>:5181` from a phone on the same Wi-Fi).

| Command | What it does |
|---|---|
| `npm run dev` | server (`tsx watch`) + Vite client with hot reload |
| `npm run build && npm start` | production: one Node process serves the client on `PORT` (default 8098) |
| `npm test` | unit tests (pictures, progress, the bucket's patch, the camera, photo colours, days and streaks) |
| `npm run typecheck` | client and server type checks |

Environment: `PORT` (8098), `STATIC_DIR` (`client/dist`).

## How it plays

- **Pictures.** The home screen lists the pictures under way, the picture of the day, the built-in
  ones (grey until they are coloured) and the player's own.
- **Colouring.** Pick a numbered colour at the bottom; its cells are tinted. A finger that starts
  on one of them paints, and goes on painting as it drags. A finger that starts anywhere else
  moves the picture. Two fingers move and zoom it; a mouse wheel zooms too. A wrong colour never
  lands: tapping a cell of another number says no and changes nothing, so there is no undo.
- **Tools** (in the header, free, as often as you like): 💡 shows the nearest cell of the colour
  in hand, 🪣 fills the whole joined patch of the cell tapped next, ⤢ shows the whole picture,
  ↺ (tapped twice) wipes the picture to start over.
- **Finished.** The numbers and lines go, confetti falls, and the picture can be saved as a PNG
  (the phone's share sheet where there is one, a download otherwise).
- **From a photo.** Choose or take a photo, frame it in the square (drag and pinch), and pick how
  hard: Easy is 24 cells a side in up to 8 colours, Medium 40 and 12, Hard 64 and 18, Very hard
  96 and 24. See-through parts of a picture become empty cells. Up to 20 are kept.
- **Every day.** One built-in picture is the picture of the day, each in turn. A day counts once
  25 cells have been coloured on any picture, and days in a row make a streak. Days are the
  device's own calendar days.

## How it is built

| Path | What |
|---|---|
| `shared/src/puzzle.ts` | a picture: size, palette, one byte per cell (0 empty, `n` a colour number); art as text into a picture; a picture to and from storage |
| `shared/src/progress.ts` | what is coloured: one bit per cell, kept apart from the picture |
| `shared/src/region.ts` | the bucket's patch and the hint's nearest cell |
| `shared/src/camera.ts` | where the picture sits on screen: fit, clamp, zoom about a point, screen point to cell |
| `shared/src/quantize.ts` | a small photo down to a few numbered colours (median cut and settling, in Lab) |
| `shared/src/daily.ts` | day numbers, the picture of the day, the streak |
| `shared/src/pictures/` | the built-in pictures as text grids (`small`, `mirrored`: left half only) or rules (`ruled`); `catalogue.ts` lists them |
| `client/src/board/` | `render` (the board on a canvas), `gestures` (paint, pan, pinch, wheel) |
| `client/src/screens/` | `home`, `play`, `create` (from a photo) |
| `client/src/store.ts` | everything kept in `localStorage`, under `dn-…` keys |
| `server/src/index.ts` | hands out the page and answers `/health`; no game state, no messages |

What the browser keeps: `dn-p-<id>` (a picture's coloured bits, base64), `dn-k-<id>` (the colour
last in hand), `dn-custom` and `dn-c-<id>` (pictures from photos), `dn-streak`, `dn-muted`.

## Adding a picture

Draw it as rows of characters in `shared/src/pictures/` (`.` is an empty cell), give each other
character a colour in `palette` (colours are numbered in that order), and add it to
`shared/src/catalogue.ts`. The tests refuse ragged rows, stray characters and unused colours.
A picture's `id` is what its progress is saved under: never change one that has shipped.
