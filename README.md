<img src="assets/readme-hero.svg" alt="tggame — multiplayer browser games for phones and laptops on the same Wi-Fi" width="1200">

## What is this

Party and arena games you play together on the same Wi-Fi: everyone opens one address on their own
phone or laptop, picks a game, and plays. No accounts, no downloads, no matchmaking — the landing
page lists everything and each game lives at `/play/<name>/`.

```sh
./build   # every game → one image
./run     # → http://localhost:8081
```

Docker or podman · only port 8081 leaves the container · `PORT=… ./run` to change it.

Last Survivor Arena · Last Survivor Run · Doodle Telephone · Drawlink · Spoons · Slurp ·
Lightbikes · Hilder Beast · Draw by Number · Shove

---

| Directory | What | Port |
|---|---|---|
| `main` | Game Night, the landing page | 8081 |
| `games/arena` | Last Survivor Arena | 8090 |
| `games/runner` | Last Survivor Run | 8091 |
| `games/tele` | Doodle Telephone | 8092 |
| `games/drawlink` | Drawlink | 8093 |
| `games/spoons` | Spoons | 8094 |
| `games/slurp` | Slurp | 8095 |
| `games/lightbike` | Lightbikes | 8096 |
| `games/hilderbeast` | Hilder Beast | 8097 |
| `games/drawbynum` | Draw by Number (one player) | 8098 |
| `games/sumo` | Shove | 8099 |

`games/` holds the games; `base/` holds the code they share (servers, clients, drawing,
platformer core, styles); see `base/README.md`. The repo is one npm workspace: `base`, `main` and
everything under `games/` (`games/*` in the root `package.json`); run `npm install` once, here
or in any project.

## One container, one port

```sh
./build            # builds every game and the landing page into the image "tggame"
./run              # http://localhost:8081
```

Only port 8081 leaves the container. The landing page is at `/` and each game at
`/play/<name>/`, WebSockets included, where `<name>` is its directory under `games/`; the games'
own ports stay inside.

- `./build` caches per project: dependencies install once, `base/` builds once, and after a
  change to one game only that game is rebuilt (a change to `base/` rebuilds the games). The
  Dockerfile is generated from the projects it finds (`main/` plus everything under `games/`
  with a `package.json`); `./build --print` shows it.
- `PORT=9000 ./run` publishes another port.
- `./run -d` runs in the background; stop it with `docker stop tggame` or `podman stop tggame`.
- `./create` makes a lasting container named `tggame` on port 8082 without starting it
  (`PORT=…`, `NAME=…` to change); start it with `docker start tggame` or `podman start tggame`.
  Run it again after `./build` and it replaces the old container, starting the new one if the
  old one was running.
- `./publish` pushes the built image to Docker Hub as `iphands/tggame`. Tags name the kind of
  machine it was built on: `latest-arm64` or `latest-x64`, plus the commit (`<commit>-arm64`).
  `latest` is whichever was pushed last. Log in first.
- `nginx/tggame.conf` is the nginx site that puts the container on the internet under HTTPS. It
  must pass WebSocket upgrades through, or the landing page loads but no game can be joined.
- The scripts use `docker` when it is installed and `podman` otherwise (`ENGINE=podman` to choose).

## Without a container

```sh
npm install                       # once, for every project
cd games/tele && npm run dev      # one game, with hot reload
npm run build                     # at the root: build everything
npm test                          # at the root: every project's tests
cd main && npm run all            # after a build: every game plus the landing page
```

See `main/README.md`, which also explains how a new game gets onto the landing page. A new game
needs nothing else: drop it under `games/` and it is part of the workspace by glob.
