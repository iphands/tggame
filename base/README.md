# @tggame/base

Code that more than one game uses. Every game depends on this package; nothing here depends on
a game.

| Folder | What | Used by |
|---|---|---|
| `src/server/` | `http` (static client, `/health`, placeholder page, WebSocket server, ping), `peers` (`pump`: budget, parse, the game's check and handler; `reclaimSeat`, `abandonWatch`, `send`, `sendEnvelope`: the `state`/`task` envelopes), `loop` (`fixedLoop`), `stamped` (each player's line of commands waiting for their tick) | all games |
| `src/client/` | `dom`, `canvas` (`fitDpr`: how sharp a canvas may be — its backing store under a pixel budget, so a 4K TV does not repaint 8.3 million pixels a frame; `createDynRes`: the budget steps down while frames stay slow and back up once they are fast, so a weak TV ends at a smaller canvas than a desktop without either being told), `fx` (confetti, toast), `fps` (`createFpsLine`: the smoothed frame-rate line for the graph), `textedit`, `storage`, `audio` engine and the common cues, `download` (a file made in the page), `net` (`SocketClient`, `wsUrl`), `clock`, `lag`, `netMeter`, `interp` (snapshot buffer), `simClock` (a clock that never jumps), `stamps` (`StampLead`: stamping commands and steering the lead), `steer` (`createSteer`: mouse, finger drag and keys to an aim point, leashed), `watch`, `rename`, `noZoom`, `gameNight` (the way back to the Game Night shelf) | all games |
| `src/client/gl/` | drawing a 2D game with the GPU, for engines that software-paint a 2D canvas (a TV): `context` (`createGl`, which refuses WebGL drawn in software; `createProgram`, `watchContext`), `texture` (a texture from a canvas baked once), `atlas` (`createAtlas`: many sprites in one texture; `ShelfPacker`), `batch` (`createBatch`: every quad of a frame in one draw call, `source-over` and `lighter` alike, `multiply` when asked; `clipTransform`), `target` (a texture to draw into: a lightmap), `mat` (`Mat2d`: a canvas's translate, scale and rotate), `stage` (`theStage`: the page's one canvas and context kept from round to round, sprites baked once and asked for by key, and the shapes with no picture: `line`, `ring`, `dashRing`, `disc`, `flat`, `poly`; a game's renderer adds only its own pictures and where they go), `color` (`colorOf`: a CSS colour as the GPU takes it), `pick` (`pickDrawing`: which of a play screen's two drawings draws, and the change to 2D when the context is lost for good or a draw throws), `pref` (`glPref`: on or off by the game's default, `?gl=1` / `?gl=0` and the lobby's switch remembered). WebGL 1, no library. A game keeps its 2D drawing as the fallback and marks its play screen `gl` when the GPU drew it | hilderbeast, slurp, lightbike, sumo |
| `src/party/` | server: `roster` (host, bots, names, colours, seats, joining, `seatView`), `protocol` (the lobby messages), `server` (the glue a party server is built from: `handleJoin`, `handleLobby`, `makeSync`, `partyHealth`, `notePings`), `serve` (`serveParty`: the HTTP side, the sockets, the join/lobby/own dispatch; `realtimeLoop`: the realtime games' step/push/snapshot cadence). client: `store` (with `isSeated`), `shell` (the page around a game), `lobby` (`lobbyKit`), `finale` (`finaleBar`, `most`), `watchRow`, `draw/` (page, pens, stroke checks, fill, paint). `types` (`SeatView`) | the party games |
| `src/platformer/` | `sim` (movement helpers both sides run), `protocol` (the core messages), `server/` (`Table`: seats, bots, lobby, command lines, the tick clock; `servePlatformer`), `client/` (socket, store, start-up, lobby overlay, `scenes` (the view rect, key map, effect helpers and the HUD scene both platformers share)), art (`color`, `themes`, `sprites`), `controls`, `quality`, `particles`, `audio`, `perfMeter`, `levels` core, constants, wire types | `arena`, `runner` |
| `src/shared/` | `text` (names, lines, word comparison, `pickLine`), `rng` (`Rng`, `makeRng`, `pick`, `randRange`), `names` (unique names, bot names, free colours), `loop` (the tick constants), `stamp` (when a command is for), `num` (`clamp`: the one clamp every side re-exports) | server and browser |
| `src/testing/` | `seeded` RNG, `party` (`join`, `seat`, `run`, `runUntil`), `line` (`PretendLine`: lag, jitter and stalls between a game and a client) | game tests |
| `css/` | `party.css`, `party-paper.css`, `party-sketch.css`, `party-ranking.css`, `party-canvas.css`, `platformer.css` | imported at the top of each game's `styles.css` |
| `config/` | `tsconfig.server.json`, `tsconfig.client.json` (the games extend them), `vite.mjs` (`gameVite`) | all games |
| `scripts/icons.mjs` | PNG icon generator; each game supplies its pixel art | all games |
| `scripts/lagcheck.mjs` | plays a game's real page in a headless Chrome on a pretend slow line; each game supplies a driver. `GL=1` plays the page's WebGL drawing (a software GPU, `&gl=force`); without it the page is told `&gl=0`. Either way the run fails if the page drew the other way | lightbike, hilderbeast, sumo, slurp |
| `scripts/smoke.mjs` | the smoke-test kit: `openClient`/`connectUntil` (a socket that joins and remembers), `until`/`check`/`fail`, `statsRun` (join, lobby, play, count the wire, verdict); each game supplies its scenario or steering | all games with a `scripts/smoke.mjs` |

Import by path: `@tggame/base/client/dom`, `@tggame/base/css/party.css`, `@tggame/base/icons`, `@tggame/base/lagcheck`,
`@tggame/base/smoke`, `@tggame/base/vite`.

## Building

The games import the built files in `dist/`. Every game's `dev`, `build`, `test` and
`typecheck` builds base first, and `npm run dev` in a game also keeps base rebuilding on change,
so there is normally nothing to do by hand. `npm run build` here does it directly.

Source files use NodeNext imports (`./x.js`), because the servers load them as plain Node ESM.

## What belongs here, and the performance rule

Move code here when two games have the same code, not when they have similar code. A game keeps
what is its own: its rules, its words, its art, its messages.

Sharing must cost nothing while a game runs. Code that runs per simulation tick, per frame, per
pointer event or per socket message may live here when it does the same work it did in the game:

- It is moved as it was. Per-game differences are settled once at start-up: an options object
  read when a server, store or screen is created, a handler handed over then and called directly
  afterwards (`pump`, `fixedLoop`, `servePlatformer`, `partyShell`), or a base class the game
  extends (`Roster`, `Table`, `StampLead`).
- Nothing is looked up, wrapped or branched on per call that the game did not look up, wrap or
  branch on before. A game's own messages are checked and handled first, so the frequent ones
  never pass through shared checks meant for the rare ones.
- Shared constants used in hot code are plain exports that the game re-exports.

Where sharing would need a hook in the middle of a tick or a frame, the code stays in its game.
That is why the physics step (`stepPlayer`), combat, bots, each predictor's replay, the drawing
pad's pointer handling, and each game's push hooks (what each socket is shown) and its snapshot
body are still per game.
