# AGENTS.md: Soft Sounds (`asmr/`)

A calm, single-player ASMR game. The server only serves the page and `/health`;
everything else lives in the browser. Read `README.md` for the surfaces.

## Commands

```sh
npm run dev         # server :8104 (tsx watch) + Vite :5199
npm test            # vitest, no server needed
npm run typecheck   # tsc for client+shared, then server+shared
npm run build       # tsc server → dist/, vite client → client/dist/
```

Before calling a change done: `npm test && npm run typecheck`.

**Do not test on 8104/5199.** Build the client to a scratch directory and start a
private server on a `PORT=18xxx` instead, stopping it by the pid that owns the port
(never `pkill` by name).

## Rules that must hold

- **No binary assets, one exception.** Sounds are WebAudio (noise, filters, oscillators),
  the cover is an SVG, icons are generated. Never add an audio or image file — except the
  slime slap recording, `client/public/sounds/slime-slap.m4a`, which Adrian supplied and
  chose over synthesis. It is fetched and decoded locally on first touch, played from
  memory, and the synthesised `slap` in `audio.ts` is the fallback if it fails to load.
  No other recording may be added without her saying so.
- **Nothing leaves the device.** No socket, no upload, no analytics. `server/src/index.ts`
  should stay small.
- **The server takes no sockets.** `wss.close()` stays: an open socket nobody handles once let a single
  oversized message crash it. `tests/server.test.ts` checks this.
- **Only our own files.** The server's content policy blocks inline scripts and styles in the HTML, and anything
  from another site. Keep it that way rather than loosening it; never put text into `innerHTML`.
- **All sound goes through `master`**, and so through the limiter (`limitedOutput` in `audio.ts`).
- **Recordings carry no metadata** (date, device, memo id): strip it before committing one.
- **Calm.** No timers, no scores, no penalties, no countdowns. Sounds are throttled;
  a drag must never turn into a buzz. `prefers-reduced-motion` is respected.
- **One finger means one thing.** Press/drag on the surface only. No long-press or
  double-tap gestures.
- **The way in stays, on touch screens.** `#gate` takes one tap before play. For touch, only a
  finger *lifting* lets a page start sound (`pointerup`, `touchend`, `click`), never
  `pointerdown`; without the gate the first touch on an iPad is silent.
- **`shared/` is pure and dependency-free**: no DOM, no `Date.now()`, no `Math.random()`.
  Server/shared files import with a `.js` suffix, client files without.
- **Storage keys are `ss-…`** (`ss-muted`, `ss-scene`), so they never collide with
  another game on the shared main page.

## The looks

Five, changed at run time; the plan is to keep one and delete the rest (`shared/src/looks/catalogue.ts` says
how). Until then:

- **The Original does not change.** Its rules in `styles.css` and its drawing in `render.ts` are the ones to
  compare against. A new look's CSS starts every rule with `[data-look='…']`, in its own sheet.
- **A look extends `Surface`** and overrides `paintBackground`, the `draw…` methods and `touched`. What may be
  touched comes from `blob()`, `zoneAt()` and `bubbles`: a look that moves things moves those, never only the picture.
- **The base constructor calls nothing** a look may override: its fields do not exist yet. `main.ts` calls
  `resize` and `setScene` once it is built.
- **Pocket's screen is read back every frame**, so its canvas and every canvas drawn onto it are
  `willReadFrequently` (`plain()`). One ordinary canvas in there costs tens of milliseconds a frame.
- **Macro has one WebGL context for good**, drawn off screen and copied to the stage; without WebGL 2 it
  falls back on the Original's drawing.
- Pocket's font is built in memory (`pixelFont.ts`): there is still no font, image or sound file.
  A new letter in its words needs a new glyph; a test spells them all.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious
members, `// ---- section` dividers. British spelling ("colour") in code and words.
Conventional commits scoped `feat(asmr): …`, `fix(asmr): …`, small logical units,
tree green at every commit.

## For Ian: `base`

- `client/audio` (`createAudio`) keeps its context and its master volume to itself, so there is no way to
  play a looping bed, a filter of our own or a cluster of grains through it. That is why
  `client/src/audio.ts` here has its own engine; only the mute switch is base's. If `createAudio` handed
  out the context and the master, this one could go.
