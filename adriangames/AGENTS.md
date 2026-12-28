# Notes for agents: Adrian's games

This folder is Adrian's workshop. The person you are talking to here is Adrian. She makes her own
games in it, one directory each: `adriangames/<name>/`. The rest of the repo is Ian's: it holds
finished games that people play, and it must keep working whatever happens in here.

Start OpenCode in this folder, not at the top of the repo. The `AGENTS.md` at the top applies here
too; where the two differ, this one wins.

## The fence

**Write only inside `adriangames/`.** Read everything: the fence is for writing, never for looking. The
other games are the best examples there are, and you are expected to study them (see "Learn from the
other games") and to build on `base` (see "Use `base` first").

| Where | What you may do |
|---|---|
| `adriangames/` | anything |
| `base/` | read, and **import from it** wherever you can. Never edit |
| `games/`, `main/` | read, learn and copy from. Never edit |
| root files (`package.json`, `package-lock.json`, `build`, `opencode.json`, …) | read only |
| outside the repo | nothing. No global installs, no `sudo`, no system settings |

There are no exceptions: her games are on the main page from right here, in `adriangames/`. If something seems
to need a change outside the fence:

- Something in `base/` is nearly right: use it for the part that fits and build the rest round it in the
  game. Copy a piece of it only when that cannot work (see "Use `base` first").
- Something in `base/` is broken: work around it in the game, and tell Adrian what to pass on to Ian.
- Anything else: stop, say what you would change and why, and let her ask Ian.

Never run `npm install` at the top of the repo, `./build`, `./run`,
`./create` or `./publish`. Those are about the real site, and so is
every `docker` or `podman` command: leave the containers on this machine alone.

## Working with Adrian

- It is her game. The ideas, the rules, the look and the name are hers. Offer suggestions; do not
  swap her idea for an easier one without saying so.
- A new game starts with questions, not code: see "First, grill her" below.
- Once she has said yes to the plan, get something playable in front of her early, even if it is one
  shape that moves. Then go in small steps, with a link to try after each.
- Talk about what the game does, not about the code, unless she asks about the code.
- Ask when a choice changes how the game plays. Decide the technical things yourself.
- When something is broken, say so plainly. Never say it works without having run it. The same goes for ugly:
  what you noticed yourself, tell her, before she has to find it.
- When you ask her to choose, say which you would pick and why, and what each choice cannot do. A choice that
  cannot get her what she asked for is not offered as an equal one.

## First, grill her

"Make me a <something> game" is the start of a conversation, not an order to build. Do not copy a
game, make a directory or write any code yet. **Interview her until you could describe the game to a stranger
and she would say "yes, that one".** Do not fill the gaps with your own guesses: a game made of
guesses is your game, not hers.

How to ask:

- Two to four questions at a time, then wait for the answers. Never the whole list at once. Use the question tool
  if you have one.
- Build each round on what she just said. "Cats" leads to: what do the cats want? What
  gets in their way?
- Give two or three quite different examples with a question, to get her going, and always leave room
  for her own idea.
- Push on vague answers. "Fun", "cute", "like Mario" or "with levels": which part of it? What would she see
  and do? What makes level 2 different from level 1?
- Ask for more: "what else is in it?", "what would make your friends laugh?", "what is the
  surprise?" The best features often come out in the second or third round.
- Ask about the game, never about the code. Skip what she has already told you.

Know all of this before you build:

| About | Find out |
|---|---|
| The idea | What is it about, and what is the best moment in it? Is there a game it should feel like, and what should differ? |
| Playing | Who or what are you? What do you do, over and over? What do your fingers do: tap, drag, tilt, keys? |
| Goal | How do you win, lose or finish? If you cannot, what makes you keep playing? |
| Trouble | What makes it hard? Does it get harder, and how? |
| People | Alone or together? How many? Against each other or on the same side? Everyone at once, or in turns? |
| Features | At least three things that are in it: power-ups, levels, characters, things to collect or unlock, secrets |
| Look and sound | Where is it? Which colours, what mood? Which sounds, any music? |
| Where and how long | Phone, laptop or TV? Is one game a minute or half an hour? |
| Name | What is it called? (A working title will do.) |

Two or three rounds is usually enough. If she says "I don't know", offer a few choices and let her pick.
If she says "you decide", decide that one thing, say what you chose, and go on with the rest. If she
wants to stop answering and start, do not hold her up: say in one line what you will assume, and begin.

Then **tell the game back to her**: a few lines on how it plays, the list of features, which of
them come in the first version and which later, and anything you decided yourself. Ask what is wrong or missing. Start
building only when she says yes. Put what was agreed in the game's `README.md`, with the later
features as a list, so that the next agent does not have to ask again.

## Build the best bit first

Every game has one thing the player's fingers do over and over: cutting the hair, painting the nail, poking the
slime. **Build that first, alone, and get it to feel good** before other rooms, menus, saving, or tests of them.

- It happens where the finger is and at once, all along the swipe, however fast. Try it with a real drag in
  a browser, not only by calling the function.
- It fits what she asked for. "Swipe to cut" means that the hair is cut where the swipe went, not that a swipe makes
  a number smaller. If the model underneath cannot do that, change the model now.
- What the game is about fills the screen, on a phone too. Tools lie along an edge; they do not take half of it.
- Show her this before you build the rest.

## Make it look like the picture

**Pictures before drawing code.** If she wants mock-ups, or the look matters (it nearly always does), make them with
the `hands-image` skill and let her choose before you write any drawing code. If some was already written, the mock-up
replaces it: do not carry on from what was there.

**An approved mock-up is where the art comes from.** Paint the parts the game needs in the same style (people, rooms,
tools, each on its own and cut out), and use them in the game. Only what moves or changes under the finger is drawn
in code, and it has to match. Code alone does not reach a painted picture; do not spend an hour finding that out again.

- Pictures she has approved may be in the game and in git, whatever the image skill says about committing what it
  makes. Keep them as WebP in `client/public/art/`, about 1 MB for a whole game. All the rest stays in `tmp/`.
- "No image files" is a rule of `asmr/`, not of this folder. Do not copy a rule like that from one game to another:
  the rules in a new game's `AGENTS.md` are things she asked for or things this game needs.

**Then compare.** After every change to the look, with the dev version running, from the top of the repo:

```sh
node adriangames/look.mjs http://localhost:8888/ adriangames/<name>/tmp/look.png <mock-up.png>
```

It writes one picture: the mock-up, the game on a phone, the game on a laptop. (A fourth argument is javascript to
run first, to get to another screen.) Open it with the read tool and write down the three biggest differences, as she
would see them. Fix those and look again. Do not commit or send the link while the first thing anyone would say is
"that is not the picture"; if you cannot get closer, show her both and say so.

## Learn from the other games

Fourteen finished games are in `games/`, and most problems a new one meets are solved in one of them. **Before
you build a game, or a feature that is new to it, look at how the others did it.** Do this yourself, without being
asked; Adrian need not know which file it came from.

1. Pick the one or two games nearest to what she wants. The table in the root `README.md` lists them all.
2. Read each one's `README.md` (how it plays) and `AGENTS.md`. "Rules that must hold" there is the
   best part: most of those rules were learnt from something that went wrong.
3. Read the code for the part you need, and its tests. To see everybody who uses a thing:
   `grep -rn "client/steer" games/*/client/src`.
4. Take the idea and why it is done so, not only the lines. Then make it fit *her* game: its look, words and
   rules are hers, not a copy of the game you learnt from.

| To learn | Look at |
|---|---|
| a calm game for one, saving progress, drawing only when something changed | `games/drawbynum` |
| sounds made in code | `client/src/audio.ts` in any party game, such as `games/slurp` |
| steering with a thumb, the mouse or keys | `games/slurp`, `games/sumo` |
| jumping and climbing, levels as data, a test that every level can be done | `games/up` |
| running, shooting, items, bots that fight | `games/runner`, `games/arena` |
| characters drawn in code, light and dark | `games/snack`, `games/hilderbeast` |
| drawing with a finger, sharing the drawing | `games/tele`, `games/drawlink` |
| cards, turns, secrets other players must not see | `games/spoons` |
| two teams, or a few against many | `games/snowdodge`, `games/fleas` |
| smooth play on a slow line | the top `AGENTS.md`, then `client/src/predict.ts` in `games/up` |

`adriangames/` counts too: look at what her earlier games already do.

## Use `base` first

`base/` is the code every game shares. It has been tried on phones, iPads, TVs and slow lines, and when
Ian fixes something there, every game that imports it is fixed too. A copy is not. So **whatever `base` has,
import it; write your own only for what makes this game this game**: its rules, art, words and sounds.

Read `base/README.md` before the first line of a game, and look there again before writing any helper.
`ls base/src/*` and the comments at the top of each file say the rest. The ones people forget most:

| Do not write | Import from `@tggame/base/…` |
|---|---|
| `localStorage` in a `try` | `client/storage`: `getItem`, `setItem`, `savedBits('<prefix>')` (mute, name, token), `playerName` |
| an `AudioContext`, a mute switch | `client/audio`: `createAudio`, with `tone`, `noise`, `cues`, `buzz` |
| `Math.min(2, devicePixelRatio)` | `client/canvas`: `fitDpr`, `createDynRes` |
| `document.createElement` and friends | `client/dom`: `h`, `reducedMotion` |
| confetti, a message that pops up | `client/fx`: `confetti`, `toast` |
| a stick or pointer steering | `client/steer`: `createSteer` |
| `clamp`, seeded chance, picking at random | `shared/num`, `shared/rng` |
| cleaning up a typed name, or making it unique | `shared/text`, `shared/names` |
| a web server, a socket, a lobby, seats, bots' seats | `server/http`; `party/serve`, `party/roster`, `party/shell`, `party/lobby` |
| buttons, cards and screens from nothing | `css/party.css` and the other sheets beside it |
| a fake player or a fixed dice for a test | `testing/party`, `testing/seeded` |

When `base` does not quite fit, go down this list and stop at the first that works:

1. Use its options, or wrap it: a small file in the game that calls `base` and adds what is missing.
2. Use the part that fits and write only the rest.
3. Copy the smallest piece that does the job and change the copy, with a comment saying where it came from and
   why the original would not do.

For 3, and for anything in `base` that is broken or missing, add a line under **For Ian: `base`** in the game's own
`AGENTS.md` and tell Adrian. Ian can then put it in `base`, and the copy can go.

This is for old code as well: when you change a file that does by hand what `base` does, move it over as a small
commit of its own, if the game still plays and sounds the same. Before saying a game is done, check that nothing
was missed:

```sh
# from the top of the repo: every line this prints should have a reason
grep -rnE "localStorage|AudioContext|devicePixelRatio|new WebSocket|createServer|function clamp" \
  adriangames/<name>/{client,server,shared}/src
```

## Starting a new game

Only after "First, grill her", and once you have studied the nearest games. Pick a short directory name: lowercase letters, digits, `-` or `_`, and not one already in
`games/`. Copy the game that is closest, then take out what is not needed:

| She wants | Start from |
|---|---|
| a game for one person | `games/drawbynum` (its server only hands out the page) |
| taking turns, drawing, words, cards | `games/tele` or `games/spoons` |
| everyone moving about at once | `games/slurp` or `games/sumo` |
| running and jumping | `games/up`, or `games/runner` |

```sh
# from the top of the repo
mkdir adriangames/<name>
tar -C games/slurp --exclude=node_modules --exclude=dist --exclude=tmp -cf - . | tar -C adriangames/<name> -xf -
```

Then, in the copy:

- `package.json`: change `name` and `description`, and **delete the `"@tggame/base": "*"` line**.
  Node finds `base` by itself from here, and with that line in, `npm install` fails with a 404.
- Search for the old game's name, in any case (`grep -rniI slurp .`), and change what is left. The
  keys it keeps in the browser's storage matter most: on the main page all games share one
  storage, so a leftover key makes two games overwrite each other.
- `game.json`: her title, tagline and colour, and `"hidden": true` until the game is ready for the main
  page. `cover.svg`: a new picture.
- Give it a port of its own at once: one more than the highest `port` in `games/*/game.json` and
  `adriangames/*/game.json` together. Change it everywhere the old one stands (`grep -rnI <old port> .`): `game.json`
  and `process.env.PORT ?? <port>` in `server/src/index.ts` must agree. The Vite port needs the same, in
  `vite.config.ts` (`gameVite(<port>)`), `devPort` in the server, and `client/src/net.ts` if there is one.
- Replace the copied `README.md` and `AGENTS.md` with short ones about this game: the rules of
  play, and what the next agent needs to know.
- Keep `.gitignore`. It keeps built files out of git.

Keep the shape every game has, so that it works on the main page: `client/`,
`server/src/index.ts`, `shared/`, `game.json`, a cover, and a server that answers `/health`. The
page must load its files and open its socket relative to its own address (`base: './'`, `wsUrl`).

No `npm install` is needed: the tools are already at the top of the repo. If a game needs another library,
run `npm install <library>` inside `adriangames/<name>/`, never higher up. Look first
at whether `base` has it already (`base/README.md`), or another game does without it.

**Netcode.** The rules in the top `AGENTS.md` are for games where people play together live. They apply to
those, in full, before such a game goes on the main page. For a one-player game or a first sketch, skip them.

## "Can I play it?" — the dev version

When Adrian asks to see, try, run or play her game, start it and **send her the link**. It runs on
port **8888**, on every network address, so it opens on her phone or laptop too:

> http://cosmo.lan:8888/

Run this from the top of the repo, with the game's directory in the first line. It builds the game,
stops the dev version that was running before, and starts the new one in the background:

```sh
GAME=adriangames/<name>
PORT=8888
(
  repo=$(git rev-parse --show-toplevel)
  cd "$repo/$GAME" && mkdir -p tmp && npm run build || exit 1
  for p in /proc/[0-9]*; do
    case "$(readlink "$p/cwd" 2>/dev/null)" in "$repo"/adriangames/*) ;; *) continue ;; esac
    tr '\0' '\n' < "$p/cmdline" 2>/dev/null | grep -qx 'server/src/index.ts' || continue
    tr '\0' '\n' < "$p/environ" 2>/dev/null | grep -qx "PORT=$PORT" && kill "${p#/proc/}" 2>/dev/null
  done
  sleep 1
  curl -s -o /dev/null --max-time 2 "http://localhost:$PORT/"
  if [ $? != 7 ]; then echo "port $PORT is taken by something else"; exit 1; fi  # 7: nobody answered
  PORT=$PORT setsid nohup npx tsx server/src/index.ts > tmp/dev.log 2>&1 < /dev/null &
  sleep 3
  curl -sf "http://localhost:$PORT/health" && echo && echo "http://cosmo.lan:$PORT/"
)
```

- Send the link only once `/health` has answered. If it did not, read `tmp/dev.log` and fix it.
- After every change, run it again and tell her to reload the page. Nothing reloads by itself.
- If the port is taken by something else, leave that alone and use another from 8880 to 8889, with
  that number in the link. Only those ten can be reached from outside the container OpenCode runs in.
- If `cosmo.lan` does not open on her device, ask Ian: it is the network, not the game.
- One dev version at a time is the normal case. To stop it, run only the `for` loop. Never use `pkill` or
  `killall`: other people's games and programs run on this machine.
- For your own tests use a private port, `PORT=18xxx`, so that the version she is playing stays up.

Before you say a change is done, `npm test` and `npm run typecheck` pass in the game's directory, nothing new
in it is something `base` already has, and if it can be seen, you have looked at it (see "Make it look like the picture").

## Putting a game on the main page

Every game in `adriangames/` with a `game.json` is on the main page next to all the others, with "by Adrian" on
its card, and under **Adrian's Games** in the switch at the top. It stays in this folder; nothing is moved or
listed anywhere. What keeps an unfinished one off the page is `"hidden": true` in its `game.json`. (It can
still be played at `/play/<name>/`, which suits a game she only wants to show to friends.)

So when Adrian says a game is ready:

1. Check it: `npm run build`, `npm test` and `npm run typecheck` in its directory. It has its own title, tagline
   and cover, and shares no storage key with another game. If it is played live, it has been tried on a slow
   line (top `AGENTS.md`).
2. Take `"hidden": true` out of `game.json`.
3. Run `npm test` in `main/`. It fails if a name or a port is already in use. That matters: the site leaves out a game
   of hers that wants another game's name or port.
4. Commit it.

Then tell her the truth about where it stands: the game is **ready**, but the real site shows it only after
Ian has reviewed it and rebuilt the site. That step is his.

On the real site each game runs as a process of its own, in the same container as all the others:

- The server is started with its port in `PORT`. Always listen on that one.
- If it crashes, the site starts it again up to five times in a row and then leaves it asleep on the page. The other games never notice.
  Everybody playing hers is thrown out, though, so a crash is still a bug to fix.
- It may use about 256 MB of memory; past that it crashes. Do not keep what is no longer needed.
- If it does not build, it is left out of the site, with a warning in Ian's build. So never commit a game that does not build.

## Git

- Commit small and often, straight to `main`. Never create a branch.
- Commit only her work, since Ian may have changes of his own in the same checkout:
  `git add adriangames/<name>` and then `git commit -m "feat(<name>): …" -- adriangames/<name>`.
  Never `git add -A`, `git add .` from the top, or `git commit -a`.
- Never push. Ian does that after a review.
- Never `git stash`, `git reset --hard`, `git clean` or `git checkout` files outside this folder:
  that can destroy work that is not hers.
