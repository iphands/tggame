# Purrpendicular

Cats. A tower. Up. One to sixteen players on their own screens race to the top of a very tall tower;
bots fill in. The first to the top wins, and the rest go on climbing: they have two more minutes to
get there too, while those at the top sit in a row and watch. (When only bots are up there you keep
the whole clock, and nobody waits for a cat that has done nothing for a quarter of a minute.) After
six minutes with nobody at the top the highest cat wins. Nobody is ever out: whoever falls off lands
on whatever is below, looking as if they meant to.

The way up goes over the **Rooftops**, through **Pigeon City** and to the **Moon**. Each has three
layouts, picked afresh every round.

| | keys | touch |
|---|---|---|
| run | arrows, or A and D | a thumb anywhere: the stick appears under it |
| jump (twice, with one in the air) | Space, W or up; hold for higher, and to float down | the big button |
| drop through a ledge | S or down | pull the stick down |
| the paw: boop a cat, or use what you hold | E, X, F, Shift, Enter or a click | the paw button |

**In the way:** a duck driving a robot vacuum, cucumbers, pigeons with ties and meetings to get to,
fans, sprinklers, wet floors, and biscuits that crumble. Awnings bounce you; so does Jean Ralphio, who
is asleep. Obie runs the lift.

**In the parcels:** catnip (zoomies), a tuna rocket, buttered toast (it always lands butter down, so
you hover), loaf mode (bread cannot be booped) and yarn (a rope down for those below). The further
behind a cat is, the better its parcels: four in five are a rocket or yarn for the last cat, one in five
for the leader. Once the first person is at the top, the lowest cat finds only rockets and yarn.

**Boxes:** sit in a cardboard box and it is yours: a long fall puts you back in it. The host can
choose **No boxes**, and then you fall as far as you fall.

When it is all over, whoever won pushes a glass of water off the top shelf. It lands on you, unless you
are up there too.

```sh
npm run dev      # page on http://localhost:5186, server on 8103
npm test && npm run typecheck
npm run build && npm start   # http://localhost:8103
```

`?watch=1` is for a TV that only watches; it follows the leader. `?lag=125&jitter=20` pretends the
server is far away, and `?net=1` shows the net graph.
