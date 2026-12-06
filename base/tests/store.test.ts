import { describe, expect, it } from 'vitest';
import { partyStore } from '../src/party/store.js';

type Player = { id: string; name: string; spectator: boolean };
type State = { selfId: string; hostId: string | null; players: Player[] };

const build = () => partyStore<State, Player, null, { type: string }>()({});

function seated(spectator: boolean, selfId = 'p1') {
  const parts = build();
  parts.store.state = {
    selfId,
    hostId: 'p1',
    players: [
      { id: 'p1', name: 'One', spectator },
      { id: 'p2', name: 'Two', spectator: false },
    ],
  };
  return parts;
}

describe('partyStore isSeated', () => {
  it('is true for a player with a seat', () => {
    expect(seated(false).isSeated()).toBe(true);
  });

  it('is false for a spectator', () => {
    expect(seated(true).isSeated()).toBe(false);
  });

  it('is false before the first state arrives', () => {
    expect(build().isSeated()).toBe(false);
  });
});
