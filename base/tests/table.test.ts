import { describe, expect, it } from 'vitest';
import { Table, type TablePlayer, type TableRules, type TableWorld } from '../src/platformer/server/table.js';
import type { MoveState } from '../src/platformer/sim.js';

/** A body with every field the serializer reads, and nothing else. */
type Body = MoveState & TablePlayer;

const body = (id: string): Body => ({
  id,
  name: id,
  color: '#111',
  bot: false,
  life: 'alive',
  x: 10,
  y: 20,
  vx: 3,
  vy: -4,
  face: 1,
  grounded: false,
  platIdx: -1,
  coyoteMs: 0,
  jumpBufferMs: 0,
  prevJump: false,
  cuttable: false,
  airJumpsLeft: 1,
  dropFrom: 0,
  dropUntil: 0,
  prevBottom: 0,
  launchUntil: 0,
  boostUntil: 0,
  input: { left: false, right: false, jump: false },
});

const RULES = { capacity: 4, fallbackStartPlayers: 1, quickStartPlayers: 2, fallbackWaitMs: 30_000 };
/** A table with a real fallback wait and head counts, for the lobby tests. */
const LOBBY_RULES: TableRules = { capacity: 8, fallbackStartPlayers: 2, quickStartPlayers: 6, fallbackWaitMs: 10_000 };

/** `enqueue` holds a command for at least the next tick, so a command stamped at T is due once
 * the table has run past T. These tests stamp at T and drain at T + 1. */
class TestTable extends Table<Body, string> {
  w: TableWorld<Body> = { t: 500, phase: 'playing', players: new Map(), rng: Math.random };
  readonly done: Array<[string, string]> = [];
  /** Rounds begun: one per `beginCountdown`. */
  started = 0;

  constructor(private readonly rules: TableRules = RULES) {
    super(rules, ['#111'], ['Bot']);
  }
  protected makePlayer(id: string, name: string, color: string, bot: boolean): Body {
    const p = body(id);
    p.name = name;
    p.color = color;
    p.bot = bot;
    return p;
  }
  protected placeAtSpawn(): void {}
  protected resetToLobby(): void {}
  protected beginCountdown(): void {
    this.started++;
  }
  protected runTick(): void {}
  leave(id: string): void {
    this.vacate(id);
  }

  /** The lobby as the game's runTick sees it: sim time passes, the lobby ticks. */
  lobbyTick(ms: number): void {
    this.w.phase = 'lobby';
    this.w.t += ms;
    this.tickLobby();
  }

  /** The two protected halves, open for the test. */
  feed(id: string, tick: number, seq: number, act: string): void {
    this.enqueue(id, { tick, seq }, act);
  }
  drain(): void {
    this.runDue((p, act) => this.done.push([p.id, act]));
  }
  ackOf(id: string): number {
    return this.lines.get(id)?.ack ?? -1;
  }
  self(id: string, extra?: Record<string, unknown>): unknown {
    const p = this.w.players.get(id);
    return p ? this.selfStateOf(p, extra) : null;
  }
}

describe('Table.runDue', () => {
  it('runs due commands oldest first, and leaves future ones', () => {
    const t = new TestTable();
    t.w.players.set('a', body('a'));
    t.tick = 100;
    t.feed('a', 100, 1, 'first'); // held for the next tick: due at 101
    t.feed('a', 101, 2, 'second'); // never before the one ahead, so also at 101
    t.feed('a', 150, 3, 'later'); // clamped to the lead window, still in the future
    t.tick = 101;
    t.drain();
    expect(t.done).toEqual([
      ['a', 'first'],
      ['a', 'second'],
    ]);
    expect(t.ackOf('a')).toBe(2);
  });

  it('acks the commands of a player who is gone, and runs none of them', () => {
    const t = new TestTable();
    t.tick = 100;
    t.feed('ghost', 100, 7, 'anything');
    t.tick = 101;
    t.drain();
    expect(t.done).toEqual([]);
    expect(t.ackOf('ghost')).toBe(7);
  });
});

describe('Table.selfStateOf', () => {
  it('sends the ack, the sim clock and every MoveState field', () => {
    const t = new TestTable();
    t.w.players.set('a', body('a'));
    const s = t.self('a') as Record<string, unknown>;
    expect(s).toMatchObject({
      ack: 0,
      slack: null,
      t: 500,
      x: 10,
      y: 20,
      vx: 3,
      vy: -4,
      face: 1,
      grounded: false,
      platIdx: -1,
      coyoteMs: 0,
      jumpBufferMs: 0,
      prevJump: false,
      cuttable: false,
      airJumpsLeft: 1,
      dropFrom: 0,
      dropUntil: 0,
      prevBottom: 0,
      launchUntil: 0,
      boostUntil: 0,
      input: { left: false, right: false, jump: false },
    });
  });

  it('tells the slack once and forgets it', () => {
    const t = new TestTable();
    t.tick = 100;
    t.w.players.set('a', body('a'));
    t.feed('a', 102, 1, 'x'); // stamped two ticks ahead: slack 1
    expect((t.self('a') as { slack: number | null }).slack).toBe(1);
    expect((t.self('a') as { slack: number | null }).slack).toBeNull();
  });

  it('merges the game extras over the core', () => {
    const t = new TestTable();
    t.w.players.set('a', body('a'));
    expect(t.self('a', { speedMul: 1.5, scrollX: 7 })).toMatchObject({ speedMul: 1.5, scrollX: 7 });
  });
});

describe('Table lobby auto-start', () => {
  it('arms once the fallback head count is in, and starts after the wait', () => {
    const t = new TestTable(LOBBY_RULES);
    t.w.phase = 'lobby'; // joins in the lobby do not trip the solo-practice restart
    t.join('a');
    t.lobbyTick(LOBBY_RULES.fallbackWaitMs * 2); // below the head count: nothing arms
    expect(t.started).toBe(0);
    t.join('b');
    t.lobbyTick(1); // the wait arms
    expect(t.started).toBe(0);
    t.lobbyTick(LOBBY_RULES.fallbackWaitMs + 100);
    expect(t.started).toBe(1);
  });

  it('counts the wait down for the clients, and starts at once at the quick head count', () => {
    const t = new TestTable(LOBBY_RULES);
    t.w.phase = 'lobby';
    t.join('a');
    t.join('b');
    t.lobbyTick(1); // the wait arms
    expect(t.autoStartMs()).toBe(LOBBY_RULES.fallbackWaitMs);
    t.lobbyTick(999);
    expect(t.autoStartMs()).toBe(LOBBY_RULES.fallbackWaitMs - 999);
    expect(t.started).toBe(0);
    for (let i = 0; i < LOBBY_RULES.quickStartPlayers - 2; i++) t.join(`p${i}`);
    t.lobbyTick(1);
    expect(t.started).toBe(1); // the quick head count starts without waiting
    expect(t.autoStartMs()).toBe(0);
  });
});

describe('Table host-starts', () => {
  const HOSTED: TableRules = { ...LOBBY_RULES, hostStarts: true };

  it('the lobby waits: no head count starts a round by itself', () => {
    const t = new TestTable(HOSTED);
    t.w.phase = 'lobby';
    for (let i = 0; i < 8; i++) t.join(`p${i}`);
    t.lobbyTick(HOSTED.fallbackWaitMs * 3);
    expect(t.started).toBe(0);
    expect(t.autoStartMs()).toBeNull();
  });

  it('only the host may start the round', () => {
    const t = new TestTable(HOSTED);
    t.w.phase = 'lobby';
    const alice = t.join('Alice')!.id;
    const bob = t.join('Bob')!.id;
    t.restart(bob); // not the host: ignored
    expect(t.started).toBe(0);
    t.restart(alice);
    expect(t.started).toBe(1);
  });

  it('the house host starts when they are here; else the first human', () => {
    const t = new TestTable(HOSTED);
    expect(t.hostId()).toBeNull(); // bots are never the host, and neither is nobody
    const alice = t.join('Alice')!.id;
    t.addBot();
    expect(t.hostId()).toBe(alice);
    const easy = t.join('EasyE')!.id;
    expect(t.hostId()).toBe(easy); // EasyE hosts every game they are in
    t.leave(easy);
    expect(t.hostId()).toBe(alice); // and it hands back when they go
  });
});
