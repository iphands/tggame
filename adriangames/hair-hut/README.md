# Hair Hut

A calm, single-player haircut salon toy in pink and pastel. Cut, brush, wash, dry and dye hair,
or mix a colour of your own. There are no timers, scores, penalties or customer requests: stay as
long as you like, and switch between three customers whenever you like. Everything stays on your
device.

## Quick start

```sh
npm run dev        # server on :8106, client on :5202
npm test           # pure salon-rule tests
npm run typecheck  # client+shared, then server+shared
npm run build && npm start  # one process on PORT (default 8106)
```

Open `http://localhost:5202` while developing, or the built game on `PORT`. Environment: `PORT`
(8106) and `STATIC_DIR` (`client/dist`).

## How it plays

- **Customers.** Choose Mia, Lulu or Sol at the top. Each customer keeps their own hair, colour,
  wash and dry state on this device.
- **Chair.** Pick **Scissors** or **Brush** on the table, then drag a finger across the hair. A
  scissor swipe trims the strands under your finger; brushing smooths them. No long-press or
  double-tap gestures.
- **Style machine.** Swipe to browse the ready-made hairstyles, then tap a style or use its arrows
  to apply a fresh full style immediately. This replaces the previous cut and leaves Scissors ready,
  so you can trim the new style yourself.
- **Wash and dry.** The **Wash** and **Dry** stations are separate. Tap **Wash hair** at the sink
  to clean and wet the hair, then **Dry hair** at the dryer station.
- **Dye shelf.** Tap a bottle to choose a dye, then drag on the hair to colour the locks under your
  finger. The crown dyes in local sections too, never the whole head at once. Open **Mix + +** for
  the colour wheel; **Use this colour** selects your custom dye for the next drag.
- **Saving.** Each customer's hair is saved in the browser under `hh-…` keys. Nothing is uploaded,
  and there is no socket or game state on the server.

## How it is built

| Path | What |
|---|---|
| `shared/src/salon.ts` | pure customers, hair rules, saved-state decoding and colour maths |
| `client/src/render.ts` | the salon, person, chair and hair canvas |
| `client/src/colourWheel.ts` | the touch-friendly colour wheel |
| `client/src/store.ts` | browser storage under `hh-…` keys |
| `client/src/main.ts` | screens, tools, stations, pointer input and saving |
| `server/src/index.ts` | hands out the page and answers `/health`; no game state |

## Later

- Sound effects and music.
- More customers, tools and ready-made hairstyles.
- A way to save a picture of the finished salon.
