# Midnight Snack

There is a roast chicken on the counter, and **Jean Ralphio** (the cat) and **Obie** (the dog) have a
plan. It needs mice. For 1 to 16 players, one screen each, everybody on the same side: nobody plays
the cat or the dog, they do their own part by themselves, and you make it possible.

```sh
npm install        # once, at the repo root
npm run dev        # http://localhost:5185 (server on 8102), hot reload
npm test           # the rules, the houses and the netcode, no server needed
npm run typecheck
npm run build && npm start   # production build on http://localhost:8102
```

Phones on the same Wi-Fi join at `http://<your-ip>:5185`.

## Rules

- **A night** is one house and one prize: get it into the dog bed before the humans wake or the sun
  comes up. There are five, or three if the host likes: the roast chicken, the whole salmon, a string
  of sausages, the cheese board and the birthday cake. A night that goes
  wrong is played again, as often as it takes; the host can end the game from the menu.
- **Jean Ralphio climbs and knocks things down. Obie catches and carries.** They get on with the next
  step as soon as you have made it possible, and stop where they need you: the bubble over a head says
  what for. Keep them waiting too long and they say so, out loud.
- **GRAB** (Space or E) takes hold of the nearest thing, and the dots lead to its **dashed outline**.
  Stools and crates are heavy: alone you drag them, slowly, and they scrape. Together you lift, and that
  is silent. LET GO is the same button.
- **Noise** fills the meter, and at the top somebody wakes. A crash is the worst, so put the cushion
  under the prize. An animal on a **squeaky board** creaks, a little on the way out and a lot once the
  prize is down: cover it with a rug. So does a running
  mouse, a little; hold **TIPTOE** (Shift) to cross quietly.
- **Running feet patter.** The more of the crew is running about with empty hands, the faster the meter
  creeps up; when most of you tiptoe, stand still or carry, it dies down again.
- **FREEZE!** The stairs creak, and a moment later the landing light comes on. Whoever moves is seen:
  that is noise, and thirty seconds in a **cage** by the mouse hole. A friend who touches the cage lets you
  out. It happens by chance, and when you have been loud. The furniture throws long shadows, but you
  cannot hide in one: keep still.
- **A ring with a paw** wants mice standing in it: to hold a door for the two of them (mice fit under), or
  to give the signal (stand still: running through is not one). **HEAVE!** when the prize is stuck: everybody round Obie, hands empty.
- **The robot vacuum** bowls mice over. **The grandfather clock** is your friend: while it strikes,
  nothing can be heard.
- **Three stars** a night: getting it home, with 30% of the night to spare, and never past 60% noise.
- **Cheese** takes a good bite (12%) off the noise meter, so it is worth saving for after a crash. One piece in
  every house lies on a squeaky board.

Eight or more in the crew get a rug or two more to lay. With fewer than three, bots make it up. Anybody
can join in the middle of a night. The host picks how lightly the humans sleep.

## The netcode

The server is 125 ms away, so everything is judged on that line (see the root `AGENTS.md`).

- **Every command is stamped** with the tick it is for, and done on that tick by the page's own
  prediction and by the server, with the same code (`shared/src/sim.ts`). The furniture stands still and
  the vacuum is a function of the tick, so a mouse with empty hands is never wrong.
- **What is carried is predicted too.** Alone that is exact. Together it is a guess that the others go on
  as they were; when they turn, it eases across, and the net graph counts it apart.
- **The light is judged by your own screen.** Every command says which moment the page was showing, and
  the server asks whether you were moving when the light was on *there* (up to 400 ms late).
- **Being caged, and let out, is the server's news.** It is never predicted, and never counted as a wrong
  guess; the time in the cage is a plain countdown, so that part is exact.

## Layout

See `AGENTS.md`. `cover.svg` is drawn from the game's own art by `npx tsx scripts/make-cover.ts`.
