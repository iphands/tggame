# AGENTS.md: Draw by Number (`drawbynum/`)

A colour-by-number game for one player. Unlike every other game here it has no multiplayer
state: the server only serves the page and `/health`, and everything else lives in the browser.
Read `README.md` for how it plays and what is kept where.

## Commands

```sh
npm run dev         # server :8098 (tsx watch) + Vite :5181
npm test            # vitest, under a second, no server needed
npm run typecheck   # tsc for client+shared, then server+shared
npm run build       # tsc server → dist/, vite client → client/dist/
```

Before calling a change done: `npm test && npm run typecheck`.

**Do not test on 8098/5181.** Someone may be playing there. Build the client to a scratch
directory and start a private server, and stop it by the pid that owns the port (never `pkill`
by name: the sibling games run the same commands):

```sh
npx vite build --outDir <scratch> --emptyOutDir
PORT=18098 STATIC_DIR=<scratch> npx tsx server/src/index.ts
```

There is no browser test harness in the repo. A change to the board, the gestures or a screen
is checked by playing it at phone size with touch (headless Chrome driven over its debugging
port does this well: touch start, move and end, then a screenshot).

## Rules that must hold

- **Nothing leaves the device.** No message, no upload, no analytics. A photo is read in the
  page, and only the puzzle made from it is kept. Do not add a socket or a request "just for X"
  without the owner asking for it; `server/src/index.ts` should stay a dozen lines.
- **The picture and the progress are two things.** A `Puzzle` is never written after it is made;
  what the player has done is a `Progress` (one bit per cell). Never store colours the player
  chose: a cell is coloured or it is not.
- **A wrong colour never lands.** `fill` (in `progress.ts`) is the only way a cell is coloured,
  and it refuses the wrong number, an empty cell and a cell already done. That is why there is
  no undo; do not add one, add nothing that needs one.
- **A picture's `id` is its save key.** Changing the `id` of a built-in picture, or the cells of
  one, orphans or scrambles what players have coloured. Add new pictures; leave shipped ones be.
- **Saved text is checked on the way back in.** `decodePuzzle`, `decodeProgress` and
  `decodeStreak` take anything and give back something sane. Storage can hold rubbish, and can
  refuse a write: `addCustom` and `saveProgress` read back what they wrote and the player is told
  when it did not keep.
- **`shared/` is pure and dependency-free**: no DOM, no `Date.now()`, no `Math.random()`. The
  day comes in as a number, a photo as bytes. Server and shared files import with a `.js`
  suffix, client files without. Anything that can be decided without the DOM (where the camera
  goes, which cells a tool fills, what colours a photo has) is decided there and tested.
- **The board draws on demand.** `Board.redraw()` asks for one frame; nothing runs while the
  player is looking at a still picture. Colouring a cell rewrites one pixel of the hidden sheet
  (`ink`), never the whole sheet. Lines and numbers are drawn only for the cells in view.
- **One finger means one thing.** It paints if it starts on a cell of the colour in hand,
  otherwise it moves the picture; a second finger ends a stroke and never undoes it. Keep new
  gestures out of the way of both (long presses and double taps fight with fast colouring).
- **The one animation of the picture is its end** (`Board.celebrate`): a sweep of light, then the board is still
  again and draws nothing.
- **Calm.** No timers, no penalties, no countdowns, nothing to buy, no limit on the tools. A
  fill gets a tick and a tiny buzz, not an animation: people colour dozens of cells a second.
- **The streak is the device's own.** Local calendar days, local clock. With one player and no
  prize there is nothing for a server to referee; do not move it there.
- **No binary assets.** Pictures are text or rules, sounds are WebAudio, icons are generated.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious members,
`// ---- section` dividers. British spelling ("colour") in code and words alike. Conventional
commits scoped like the rest of the repo (`feat(drawbynum): …`, `fix(drawbynum): …`, `docs: …`),
small logical units, tree green at every commit.

## Shared code

This game is one project in an npm workspace. Code it shares with the other games lives in
`../../base` and is imported as `@tggame/base/...`; read `../../base/README.md` before copying code
from another game. The board's pointer handling stays here (base's rule: per-pointer-event code
is shared only when it is the same code). The page does not use `partyShell`, which needs a
socket; it borrows only the `Screen` type from it.
