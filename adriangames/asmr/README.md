# Soft Sounds

A calm ASMR game for one player. Slime opens by default — a gift-wrapped blob to peel,
crack and squelch — and the other five surfaces are one tap away. Pick a surface, touch
it, listen. Almost every sound
is synthesised live with WebAudio — the one exception is the slime slap, a recording
Adrian supplied (`client/public/sounds/slime-slap.m4a`), fetched and decoded locally
on first touch. Nothing is uploaded, and nothing leaves the device.

## Quick start

```sh
npm run dev        # server on :8104, client on :5199
npm test           # unit tests for the pure scene maths
npm run typecheck  # client and server type checks
npm run build && npm start   # production: one process on PORT (default 8104)
```

Environment: `PORT` (8104), `STATIC_DIR` (`client/dist`).

## The way in

On a touch screen the game opens on a breathing orb: "Breathe in… and tap to let it out".
Phones and tablets allow sound only after a finger has lifted once, so that tap is what makes
the first touch on the slime sound. With a mouse there is no such screen.

## The surfaces

| Surface | Touch | Sound |
|---|---|---|
| Rain | Drag across the glass | Droplets and ripples, over a soft rain bed that swells while you touch |
| Bubbles | Tap a bubble | A crisp pop, higher toward the right; the bubble drifts back in |
| Paper | Drag across the page | A crinkle that follows how fast you move |
| Keys | Tap a wooden key | A soft pentatonic note, low to high (keys 1–5 switch surfaces; on Keys, `1`–`9`, `0`, `-`, `=` play) |
| Sand | Sweep through the grains | Fine, quiet ticks as grains roll aside |
| Slime | Drag to peel the fabric bow, poke the crunchy shell, then hold and drag the slime | A soft crinkle, a crack and crunch, then one continuous voice that follows your hand through the rainbow; **Done** re-wraps it fresh |

One finger means one thing: a press or drag on the surface, never a long-press trick.
Sounds are throttled (about one every 35–45 ms), so a fast sweep stays musical instead
of turning into a buzz. Muting and the last surface chosen are kept in `localStorage`
under `ss-…` keys.

## How it is built

| Path | What |
|---|---|
| `shared/src/scenes.ts` | Scene list, the key scale, pitch/speed maths, sound throttling — pure, no DOM, no clock, no randomness |
| `client/src/audio.ts` | The WebAudio engine: noise bursts, notes, the looping rain bed |
| `client/src/render.ts` | Canvas pictures for the six surfaces |
| `client/src/main.ts` | Picker, pointer handling, scene switching, rain-bed lifecycle |
| `server/src/index.ts` | Hands out the page and answers `/health`; no game state |

## Adding a surface

Add a `Scene` to `shared/src/scenes.ts`, a sound in `client/src/audio.ts`, a picture in
`client/src/render.ts`, and a case in the pointer handlers in `client/src/main.ts`.
Test the maths in `tests/scenes.test.ts` first.
