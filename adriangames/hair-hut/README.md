# Hair Hut

A calm hair salon for one, in pink and pastel. Somebody sits in your chair with a full head of
hair, and you do what you like with it: cut, clip, brush, curl, dye, wash and dry. There are no
timers, scores, penalties or requests. Three customers keep their hair until you change it, and
everything stays on your device.

## Quick start

```sh
npm run dev        # server on :8106, client on :5202
npm test           # the hair's rules, no server needed
npm run typecheck  # client+shared, then server+shared
npm run build && npm start  # one process on PORT (default 8106)
```

Open `http://localhost:5202` while developing, or the built game on `PORT`. Environment: `PORT`
(8106) and `STATIC_DIR` (`client/dist`). The browser needs WebGL2; without it the page says so.

## How it plays

- **The customer fills the screen.** The tools lie on a slim table under them (beside them on a
  phone held sideways).
- **Pick up a tool and use it.** Tap it and then work on the hair, or press it and carry it there in
  one go. On a touch screen the working end floats a little above your finger, so you can see what
  you are doing.
- **A dashed guide shows the local working area.** Hover with a mouse or hold a tool on touch to see
  a lilac and cream circle at its working end. It is a local guide, not a map of the whole stroke;
  shower and dryer keep their directional effects without a circle.
- **Scissors** cut every strand exactly where the blades cross it, and the ends fall to the floor.
  One swipe makes a bob; small snips make layers. Scissors carried straight from the table wait until you
  hold them still, so nothing is cut on the way.
- **Clippers** make it very short, but never bald. **Grow** makes hair grow back where you pour it.
- **Brush** smooths hair and sweeps it where you stroke. **Tongs** make curls, waves or straight hair.
- **Dye.** Pick a bottle and paint the strands you touch. The bottle with **+ +** opens the colour
  wheel to mix your own.
- **Styles** is the hairstyle machine: swipe through eleven styles, including twin braids, a top bun
  and space buns, shown on your own customer. Picking one puts it on at once, keeps the colour, and
  leaves the scissors in your hand.
- **Accessories** (the bow button over the table) puts a pink bow, pearl clip, daisy clip, headband,
  sun hat or beret on your customer. **Faces** (the smile button) gives them a happy, sad, mad or
  duck-lips face, painted to match their own skin and features. Accessories, faces and undo are saved
  with each customer.
- **Wash** and **Dry** are places of their own: shampoo and shower, then towel and hair dryer. Wet hair
  is darker and hangs; dry it and the air pushes it about.
- **Undo** goes back up to 24 steps. **…** has the photo, the sound and starting again.
- **Keys:** the numbers pick tools, `Ctrl+Z` undoes, `Esc` closes a card.

## How it is built

| Path | What |
|---|---|
| `shared/src/groom.ts` | where hair grows, and how each style combs it |
| `shared/src/hair.ts` | the head of hair: movement, and what each tool does to it |
| `shared/src/radii.ts` | the shared tool radii and local-guide choices |
| `shared/src/customers.ts`, `colour.ts`, `save.ts`, `looks.ts` | who sits down, dyes, accessories and faces, the saved text |
| `client/src/salonGl.ts`, `hairGl.ts` | the picture: room, customer, hair, in WebGL2 |
| `client/src/tools.ts` | the ten tools and what each does while held |
| `client/src/guide.ts` | the local guide's mapping, sizing and visibility rules |
| `client/src/main.ts` | the page: table, cards, tool in the hand, undo, saving |
| `client/src/audio.ts`, `bits.ts`, `wheel.ts`, `store.ts` | sounds, bubbles and sparkles, colour wheel, storage |
| `client/public/art/` | the painted people, rooms and tools |
| `server/src/index.ts` | hands out the page and answers `/health`; no game state |

## Later

- More customers, styles, accessories and faces; music.
