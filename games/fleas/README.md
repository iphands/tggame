# Fleas!

One cat, one dog, and everybody else is a flea. For 1 to 16 players, one screen each. **Jean
Ralphio** (the cat) and **Obie** (the dog) are best friends, on the same side: they share one itch
meter, and neither can reach their own back. If they last until bath time, they win. If the meter
fills first, the fleas do. A new pair takes over every round, and bots make up the fleas.

```sh
npm install        # once, at the repo root
npm run dev        # http://localhost:5184 (server on 8101), hot reload
npm test           # the rules and the netcode, no server needed
npm run typecheck
npm run build && npm start   # production build on http://localhost:8101
```

Phones on the same Wi-Fi join at `http://<your-ip>:5184`.

## Rules

- **Rounds** last a minute. With three or more people everybody is a pet once (or twice: the host
  picks), two at a time. Two people are the pair every round and swap over. One plays Jean Ralphio,
  then Obie, each beside a bot, and then a round as a flea. Bots make it at least five fleas.
- **A flea** crawls through the fur of whoever it rides. Hold **DRINK** (Space) to sip: every sip
  scores, and fills the itch meter. The fur runs dry where you drink, so keep moving. **JUMP** (Shift)
  goes to the other animal, along the back, or out onto the grass. Nobody is ever out: a flea that is
  knocked off lands in the grass and jumps back on.
- **Hold on or drink, never both.** A flea that is not drinking, crawling or in the air holds on.
- **A red ring: run.** Jean Ralphio's **LICK** is slow and small, and takes every flea in it.
- **A yellow ring: hold on.** Obie's **NUZZLE** is quick and wide, and takes only fleas that are not
  holding on. So does a **SCRATCH** (Shift), which each of them can do, but only to their own neck.
- **The hose.** When the tap is ready, Obie carries the hose near it and drops it, and Jean Ralphio
  turns the tap on. The hose sputters for a moment (fleas, jump off!), and then everything on an
  animal inside its ring is washed off.
- **Winners:** the pair that did best, and the flea who drank the most.

A flea's screen is close up on the fur, a pet's shows the yard, and a screen that only watches (a
TV) shows all of it.

## The netcode

The server is 125 ms away, so everything is judged on that line (see the root `AGENTS.md`).

- **Every command is stamped** with the tick it is for, and done on that tick by the page's own
  prediction and by the server, with the same code (`shared/src/sim.ts`).
- **A flea's place is a place on an animal**, not in the yard. So our own flea is predicted exactly,
  even though the animal under it is drawn a little in the past.
- **A jump names the spot it is aimed at**, on the animal as the jumper saw it. An animal that has run
  on since is still landed on.
- **A lick waits for its fleas.** Every command says which moment the player's screen was showing. The
  server settles a lick on a flea only when that flea's own screen has reached it, and never more
  than 350 ms late. If you had crawled out of the ring on your screen, you were out.

## Layout

See `AGENTS.md`. `cover.svg` is drawn from the game's own art by `npx tsx scripts/make-cover.ts`.
