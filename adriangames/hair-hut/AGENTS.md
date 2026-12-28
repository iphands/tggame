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

- **The haircut is the subject.** The customer fills the screen and the table stays slim. Anything
  new goes in the strip over the table or on a card, never in a panel beside the hair.
- **Nothing leaves the device.** No socket, upload, analytics or game state on the server.
- **Calm and unlimited.** No timers, scores, penalties, countdowns, unlocks or customer requests.
- **A cut is where the blade was.** `Hair.cut` trims each strand at the point the blades' path
  crosses it, for the whole path since the last event, so a fast swipe misses nothing. Never cut by
  distance to the pointer or in steps: that is what felt bad in the first version.
- **A tool does nothing over the table.** On touch the working end is 62 px above the finger, so it
  may already be in the hair when the finger is still on the table (`arm` in `main.ts`).
- **One finger means one thing**: the tool in the hand works. No long-press, double-tap or pinch.
- **Every change can be undone**, a stroke at a time.
- **A style applies at once** and leaves Scissors ready. It replaces the cut and keeps the colour.
- **Dye is dragged on**, strand by strand; a bottle only picks the colour. Washing and drying are
  places of their own and never happen by themselves.
- **Still hair costs nothing.** The page draws only while something moves (`Hair.moving`).
- **Saved text is checked.** `decodeHair` takes only sound text and otherwise leaves the hair alone;
  storage keys are `hh-…`. A change to the number of strands, points or the roots' order must change the
  version at the front of the text.
- **`shared/` is pure**: no DOM, no `Date.now()`, no `Math.random()`. Server and shared files use
  `.js` suffixes for relative imports; client files use extensionless imports.

## How the hair works

640 strands of 22 points, back ones first. `growRoots` puts the roots on a round scalp; `groom` combs
each strand over the skull in 3D and flattens it into the picture's space (1024 × 1248, the customer
paintings' own pixels). That gives `rest`, where a strand hangs; `len` says how much of it is left, so
growing back needs nothing stored. `step`
lets it swing back to `rest`. Tools and cuts work on this middle line of a strand (`Hair.at`). Curl is only
drawn: the ribbon shader in `hairGl.ts` swings the strand to either side of the line, by some 20 units at
most. Keep it about that small, or cuts will miss the hair that is seen.

## The art

Painted with the local image server (`hands-image` skill, qwen-image-2.1-turbo-Q8_0) to match the mock-ups
that were agreed on, which are in `tmp/hands/hair-hut/concept/final/` with `STYLE.md` (not in git).
New art is fine when it matches them; people are painted **bald**, since the hair is drawn live.
Prompts, raw pictures and the scripts that cut them out are in `tmp/hands/hair-hut/rewrite/`, and
`check/` there has the scripts that photograph and play the page. Seeds:

| Art | Seeds |
|---|---|
| customers (image to image, 0.68) | mia_b 21, lulu_b 21, sol_b 22; closed eyes mia 6, lulu 5, sol 5 |
| rooms, wide / tall | salon 42 / 52, wash 41 / 52, dry 41 / 52 |
| tools | brush, clippers, dye brush, shampoo, shower, tongs, towel 61; dryer, scissors, tonic 62 |
| bottle, chair | 71, 72 |

The skulls in `customers.ts` were fitted to these paintings by eye: a new painting needs a new skull.
`cover.webp` is made of the same pieces.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious members,
`// ---- section` dividers. British spelling ("colour") in code and words alike. Conventional
commits scoped `feat(hair-hut): …`, `fix(hair-hut): …`, small logical units, straight to `main`.

## Shared code

Import from `@tggame/base/…` rather than rewriting: `client/gl/*`, `client/canvas`, `client/audio`,
`client/storage`, `client/dom`, `client/download`, `client/gameNight` and `client/noZoom` are in use.
The hair, its shaders and the tool in the hand are this game's own.

A headless screenshot at two pixels per point can halve a touch that is still on its way (Chrome's
doing, not the game's): wait a moment between the last touch and the picture.
