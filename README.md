<img src="assets/readme-hero.svg" alt="tggame — browser games for phones and laptops" width="1200">

## What is this

Browser games for phones and laptops. Twelve are party or arena games you play together on the same
Wi-Fi; Draw by Number is a single-player colouring game that stays on your device. Everyone opens
one address on their own phone or laptop, picks a game, and plays. No accounts, no app to download,
no matchmaking — the landing page lists everything and each game lives at `/play/<name>/`. In every
multiplayer game a spare screen can watch instead of play: **Just watch** on the join screen, or
`?watch=1` on the game's address. It takes no seat.

```sh
./build   # every game → one image
./run     # → http://localhost:8081
```

Docker or podman · only port 8081 leaves the container · `PORT=… ./run` to change it.

Last Survivor Arena · Last Survivor Run · Doodle Telephone · Drawlink · Spoons · Slurp ·
Lightbikes · Hilder Beast · Draw by Number · Shove · Snow Dodge ·
Midnight Snack

---

| Directory | What | Players | Port |
|---|---|---|---|
| `main` | Game Night, the landing page | — | 8081 |
| `games/arena` | Last Survivor Arena | 1–16 | 8090 |
| `games/runner` | Last Survivor Run | 1–16 | 8091 |
| `games/tele` | Doodle Telephone | 3–16 | 8092 |
| `games/drawlink` | Drawlink | 3–16 | 8093 |
| `games/spoons` | Spoons | 3–16 | 8094 |
| `games/slurp` | Slurp | 1–16, co-op | 8095 |
| `games/lightbike` | Lightbikes | 2–16 | 8096 |
| `games/hilderbeast` | Hilder Beast | 2–24 | 8097 |
| `games/drawbynum` | Draw by Number | 1 | 8098 |
| `games/sumo` | Shove | 2–8 | 8099 |
| `games/snowdodge` | Snow Dodge | 1–16, two teams | 8100 |
| `games/fleas` | Fleas! (kept off the shelf; at `/play/fleas/`) | 1–16, a pair against the rest | 8101 |
| `games/snack` | Midnight Snack | 1–16, co-op | 8102 |
| `games/up` | Purrpendicular | 1–16 | 8103 |

`adriangames/` holds Adrian's own games, made in her own OpenCode sessions (`adriangames/AGENTS.md`). They are on the landing
page with the others, marked "by Adrian", and the switch **All | Adrian's Games** (or `/?show=adrian`) shows only hers.
Ports are shared out over both directories.

`games/` holds the games; `base/` holds the code they share: server and client plumbing, netcode
helpers, drawing, the platformer core, styles and test kits; see `base/README.md`. The repo is one
npm workspace: `base`, `main` and everything under `games/` (`games/*` in the root `package.json`), but not
`adriangames/`, so nothing in there can upset the install;
run `npm install` once, here or in any project.

## One container, one port

```sh
./build            # builds every game and the landing page into the image "tggame"
./run              # http://localhost:8081
```

Only port 8081 leaves the container. The landing page is at `/` and each game with a valid
`game.json` at `/play/<name>/`, WebSockets included, where `<name>` is its directory under `games/`;
the games' own ports stay inside.

- `./build` caches per project: dependencies install once, `base/` builds once, and after a
  change to one game only that game is rebuilt (a change to `base/` rebuilds the games). The
  Dockerfile is generated from the projects it finds (`main/` plus everything under `games/`
  with a `package.json` and a lowercase `[a-z0-9_-]` directory name); `./build --print` shows it.
- Adrian's games go into the same image and run as processes of their own, but cannot take the site down. One that does
  not build is left out, with a warning at the end of `./build`. One that crashes is started again, up to five times in a
  row, and then sleeps on the page until the container restarts; its heap is capped at 256 MB. One that wants
  another game's name or port is left out. (A game in `games/` that stops still stops the container.)
- `PORT=9000 ./run` publishes another port.
- `./run -d` runs in the background; stop it with `docker stop tggame` or `podman stop tggame`.
- `./create` makes a lasting container named `tggame` on port 8082 without starting it
  (`PORT=…`, `NAME=…` to change); start it with `docker start tggame` or `podman start tggame`.
  Run it again after `./build` and it replaces the old container, starting the new one if the
  old one was running. `./run` uses the same default name, so give one of them another name with
  `NAME=…` if both should run at once.
- `./publish` pushes the built image to Docker Hub as `iphands/tggame`. Tags name the kind of
  machine it was built on: `latest-arm64` or `latest-x64`, plus the commit (`<commit>-arm64` or
  `<commit>-x64`). `latest` is whichever was pushed last. `TAG=…` replaces the commit and
  `REPO=…` the destination. Log in first.
- `nginx/tggame.conf` is the nginx site that puts the container on the internet under HTTPS. It
  must pass WebSocket upgrades through, or the landing page loads but no game can be joined. The
  shipped site is for `play.ahands.org` and proxies to the `./create` container's default port
  8082; change its server name, certificates and `proxy_pass` for another machine.
- Every game logs what its players do, one `STAT` line each, and all of it lands in the container's
  own log: `podman logs -t tggame | grep STAT` (`-t` adds the times). Who joined, was renamed,
  dropped off and left; each game's start, rounds and end; and a line per player with what they did.
  `./create` replaces the container, and its log goes with it.
- The scripts use `docker` when it is installed and `podman` otherwise (`ENGINE=podman` to choose).
  `IMAGE=…` gives the built image another name for `build`, `run`, `create` and `publish`.

## Working without a container

Node.js 20 or newer is required.

```sh
npm install                       # at the root, once for the whole workspace
cd games/tele && npm run dev      # one game, with hot reload

# back at the root:
npm run build                     # build everything, Adrian's games too
npm test                          # every project's tests, but not those in Adrian's games
npm run typecheck                 # every project's type checks
cd main && npm run all            # after a build: every game plus the landing page
```

Each game's own README has its rules, controls and development commands. See `main/README.md`,
which explains how a new game gets onto the landing page: registering one needs nothing else, as
long as it lives under `games/`, has a `package.json`, a `game.json` and a cover, and uses the next
free port.

## Testing the multiplayer games

The multiplayer games are server-authoritative. `base/` supplies the shared clock, interpolation,
command stamps and prediction helpers, plus a pretend line with lag, jitter and stalls. Add
`?lag=125&jitter=20` to a game's address to feel a 125 ms line; add `&stall=300` for bursts like
lost TCP packets. `?net=1` shows ping, jitter and traffic.

Every multiplayer game has `scripts/smoke.mjs`, which plays it over real sockets. Lightbikes,
Hilder Beast, Shove, Slurp, Snow Dodge, Fleas! and Midnight Snack also have `scripts/lagcheck.mjs`, which plays the
real page in headless Chrome on the pretend line. Private test servers belong on `PORT=18xxx`;
`./scripts/kill-test-leftovers.sh` clears those, the test drivers and lagcheck's headless Chrome
(`-n` lists first).

## License

MIT — see [LICENSE](LICENSE).
