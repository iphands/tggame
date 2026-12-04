import { describe, expect, it } from 'vitest';
import { buildGrid } from '../client/src/grid';
import { Predictor } from '../client/src/predict';
import { Game } from '../server/src/game';
import { WALL } from '../shared/src/ride';
import { TICK_MS } from '../shared/src/constants';
import type { ArenaMessage, SnapMessage } from '../shared/src/protocol';
import { seat } from '@tggame/base/testing/party';
import { seeded } from './helpers';

const wire = <T>(m: T): T => JSON.parse(JSON.stringify(m)) as T;

describe('the cells as the client works them out', () => {
  it('lays a line from corner to corner and on to the bike, and leaves walls alone', () => {
    const solid = new Uint8Array(10 * 6);
    solid[2 * 10 + 4] = WALL;
    const out = buildGrid(solid, 10, 6, 1, [
      { idx: 0, pts: [1, 1, 5, 1, 5, 3], alive: true, x: 7, y: 3, gone: false },
      { idx: 1, pts: [2, 4, 2, 2], alive: false, x: 0, y: 0, gone: false },
      { idx: 2, pts: [8, 4, 6, 4], alive: true, x: 6, y: 4, gone: true },
    ], new Uint8Array(60));
    const rows = Array.from({ length: 6 }, (_, y) => Array.from(out.slice(y * 10, y * 10 + 10), (c) => (c === WALL ? '#' : c ? String(c) : '.')).join(''));
    expect(rows).toEqual([
      '##########',
      '#11111...#',
      '#.2.#1...#',
      '#.2..111.#',
      '#.2......#',
      '##########',
    ]);
  });

  for (const erase of [true, false]) {
    it(`are the server's own, all through rounds of bots with every toy on (erase ${erase ? 'on' : 'off'})`, () => {
      const g = new Game(seeded(11));
      const { ids } = seat(g, 1);
      for (let i = 0; i < 6; i++) g.addBot(ids[0]);
      g.configure(ids[0], { erase, length: 'long' });
      g.start(ids[0]);
      g.drop(ids[0]); // the human's bike rides itself too
      const pred = new Predictor();
      let floor = -1;
      let compared = 0;
      let rounds = 0;
      for (let i = 0; i < 60 * 240 && rounds < 4; i++) {
        g.step(TICK_MS);
        if (!g.live || g.tick % 2) continue;
        if (floor !== g.roundSeq) {
          floor = g.roundSeq;
          rounds++;
          pred.onArena(wire(g.arenaMessage()) as ArenaMessage);
        }
        pred.onSnap(wire(g.snapshot()) as SnapMessage, i * TICK_MS);
        const mine = pred.cells!;
        const theirs = g.world!.occ;
        let off = 0;
        for (let c = 0; c < theirs.length; c++) if ((mine[c] === WALL) !== (theirs[c] === WALL) || !mine[c] !== !theirs[c]) off++;
        expect(off, `round ${rounds}, tick ${g.tick}`).toBe(0);
        compared++;
      }
      expect(rounds).toBeGreaterThanOrEqual(3);
      expect(compared).toBeGreaterThan(500);
    });
  }
});
