# AGENTS.md: Drawlink (`drawlink/`)

Live draw-and-guess party game, up to 16 players. Started as a copy of `tele/` and shares its
tooling, look and conventions, but no code. Read `README.md` for the rules and protocol.

## Commands

```sh
npm run dev         # server :8093 (tsx watch) + Vite :5176
npm test            # vitest, ~1 s, no server needed
npm run typecheck   # tsc for client+shared, then server+shared
npm run build       # tsc server → dist/, vite client → client/dist/
```

Before calling a change done: `npm test && npm run typecheck`.

**Do not test on 8093/5176.** Someone may be playing there, and there is one game per server.
Start a private pair instead, and stop them by PID (never `pkill` by name: the sibling games run
the same commands):

```sh
PORT=8193 npx tsx server/src/index.ts
npx vite --port 5199 --strictPort
# open http://localhost:5199/?ws=ws://localhost:8193
node scripts/smoke.mjs ws://localhost:8193    # needs an empty lobby
```

## Layout

| Path | Role |
|---|---|
| `shared/src/constants.ts` | every tunable number and palette |
| `shared/src/round.ts` | `awardAt` (points by elapsed time) and `hintAt` (letters by elapsed time) |
| `shared/src/drawing.ts` | stroke/name/chat sanitising, `sameWord`, `givesAway` |
| `shared/src/words.ts` `moreWords.ts` | the deck: one or two words each, easy to draw, and no two that `sameWord` takes for one another (`tests/drawing.test.ts` checks) |
| `shared/src/protocol.ts` | message unions + `isClientMessage` |
| `shared/src/types.ts` | `Stroke`, `StateView`, `ChatLine`, … |
| `server/src/game.ts` | the whole game as a pure state machine |
| `server/src/index.ts` | the `serveParty` wiring, `sync()`, the tick timer |
| `server/src/bots.ts` | Guessbot names and wrong guesses |
| `client/src/main.ts` | this game's messages, its header and its words, handed to base's `partyShell` (join flow, connection, screen switching) |
| `client/src/screens/` | `lobby`, `play` (the whole game is one screen), `finale`; `index.ts` maps state → screen key |
| `client/src/pad.ts` | the shared page: pointer input → streamed strokes for the drawer, painting for everyone |
| base's `party/draw/paint.ts` `party/draw/fill.ts` | stroke painting; bucket fills, flooded at a fixed resolution so every screen agrees; the gap a fill closes (`gap.ts`) is chosen once, by the drawer, and sent as its `w` |
| `client/src/chat.ts` `players.ts` | chat/guess box, player list with whisper and vote-out |
| `client/styles.css` | this game's styling, on top of the base sheets it imports |

## Rules that must hold

- **Hidden information.** While a round runs the word may leave `Game` only through `taskFor(drawer)`.
  `viewFor` carries it only as `result`, after the round. Chat lines the drawer writes are checked
  with `givesAway`. If you add a field to `StateView` or a chat kind, extend `tests/views.test.ts`.
- **The guess sent first wins, not the one that arrived first.** Each guesser's round trip
  (measured by the server, told to `Game.notePing`, capped at `GUESS_FAIR_CAP_MS`) is taken off
  their correct guess, which is then held in `settleGuess` until nobody on a slower line could
  still have been first; the award is for when it was sent. Never end a round on arrival order.
  The clock running out is judged the same way: the round stays open for the slowest guesser's trip,
  and whatever takes the drawer away (a pass, a leave, a vote) settles a held guess first.
- **A stall delivers everything at once, and none of it may be dropped.** Chat has `CHAT_BURST`, the
  socket's budget has `MSG_BURST`; a limit that only looks at the gap to the last message loses guesses.
- **`Game` is pure.** No sockets, timers, `Date.now()` or bare `Math.random()` in `game.ts`; time
  comes in as `now` on every action and on `tick`, randomness from the injected RNG.
- **Never trust a client.** Ink goes through `sanitizeStroke` and the `DRAW_LIMITS`, strings through
  `sanitizeName` / `sanitizeChat`; host and drawer actions check authority inside `Game`.
- **Send on change.** `sync()` runs after every handled message and every tick, and resends a
  socket's state or task only when its JSON changed. Ink goes out as deltas tagged with the turn;
  a socket whose `canvasTurn` is stale gets the whole canvas instead. The drawer is never sent deltas.
- **`shared/` is dependency-free** and imported by both sides: server and shared files import with a
  `.js` suffix, client files without.
- **Screens are keyed.** `screenKey()` changing rebuilds the screen; the same key only calls
  `update()`. A game is one `play:<game>` key so the pad, the chat scroll and a half-typed guess
  survive every round.
- **A tap must not move the page under itself.** Losing the chat's focus ends typing mode and the page
  grows back at `mousedown`, so the `click` lands on something else. Anything meant to be tapped with
  the keyboard up sits inside a `keepKeyboard` element (`client/src/keyboard.ts`).
- **Typing mode keeps the newest chat lines** above the typing line, and the drawing gets the rest.
  It is edge to edge: no margin, gap, border or shadow around the drawing or under the last box.
  The page's height there is the window's own wherever the browser shrinks the page for the keyboard
  (`interactive-widget=resizes-content` in `index.html`, Android): `visualViewport.height` can go on
  counting out a toolbar the keyboard has hidden, and left a 56 px bare strip. iOS shrinks only the
  visual viewport, so both ways have to work (`client/src/keyboard.ts`).
  Check a change to it at 390x415, 375x293 and 844x200: what a phone's keyboard leaves. Fake the home
  bar too (`Emulation.setSafeAreaInsetsOverride`): phones report its inset with the keyboard over it.
- **The drawer has no chat**, neither the log nor the typing line, so no keyboard ever covers the page
  they draw on. `play.ts` hides it, and ends typing mode when a round ends and when the pen arrives.
- **The answer inks itself in once a turn** (`inkedTurn` in `play.ts`): `update()` runs for every chat line, and
  putting the word back each time would write it again each time.
- **No binary assets.** Art is CSS/SVG/canvas, sounds are WebAudio, icons are generated.
- **Tall screens are `:where(.tall)`, never `@media (max-aspect-ratio: …)`.** An upright iPad in Chrome
  sits on the 4:5 line, and its toolbar coming and going flipped the layout every frame: the screen
  shook. base's party shell sets `html.tall` with a dead band (`base/src/client/tall.ts`).

## Adding a client → server message

1. Add it to `ClientMessage` and `isClientMessage` in `shared/src/protocol.ts` (+ a case in `tests/protocol.test.ts`).
2. Add a method on `Game` that validates phase, seat and authority itself.
3. Dispatch it in the `own` handler in `server/src/index.ts`.
4. Send it from the client with `send()` from `client/src/store.ts`.
5. Document it in the README protocol table.

## Conventions

TypeScript strict, 2-space indent, single quotes, semicolons, JSDoc on non-obvious members,
`// ---- section` dividers. Conventional commits scoped like the rest of the repo
(`feat(drawlink): …`, `fix(drawlink): …`, `docs: …`), small logical units, tree green at every commit.

## Shared code

This game is one project in an npm workspace. Code it shares with the other games lives in
`../../base` and is imported as `@tggame/base/...`; read `../../base/README.md` before copying code
from another game or adding hooks to anything that runs per tick, frame or message.
