# Purrpendicular

Cats. A tower. Up. One to sixteen players on their own screens race to the top of a very tall tower;
bots fill in. The first to the top wins, and after six minutes the highest cat does. Nobody is ever
out: whoever falls off lands on whatever is below, looking as if they meant to.

**Not finished**: so far there are the Rooftops, in plain shapes, to try how climbing feels.

| | keys | touch |
|---|---|---|
| run | arrows, or A and D | the pad under the left thumb; slide across it to turn |
| jump (twice, with one in the air) | Space, W or up; hold for higher, and to float down | the big button |
| drop through a ledge | S or down | pull the pad down |

```sh
npm run dev      # page on http://localhost:5186, server on 8103
npm test && npm run typecheck
npm run build && npm start   # http://localhost:8103
```

`?watch=1` is for a TV that only watches; it follows the leader. `?lag=125&jitter=20` pretends the
server is far away, and `?net=1` shows the net graph.
