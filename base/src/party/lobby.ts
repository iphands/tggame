/** The parts of a lobby every party game has: who is in, the host's buttons, where friends join. */
import { h, tilt, type Child } from '../client/dom.js';
import { NO_GL } from '../client/gl/guard.js';
import { watchRow } from './watchRow.js';

type LobbyOut = { type: 'start' } | { type: 'addBot' } | { type: 'removeBot' } | { type: 'watch'; on: boolean };
type Seat = { id: string; name: string; color: string; bot: boolean; spectator: boolean; watcher: boolean };

/**
 * The numbered rules list under a lobby. One li per step, and every step's content wrapped in a
 * single span. The reason for the span: `.howto li` in party.css is a two-column grid (the number,
 * the text), and a grid makes every child of an li — contiguous text runs included — its own item,
 * so a step written as mixed children would drop its `<b>` alone into the 26px number column and
 * wrap it one word per line. A step is one array of children; a lone node or string is a step of
 * its own. A step must carry content: falsy steps and empty arrays are skipped rather than
 * numbered, so an undecided rule leaves no blank circle.
 */
export function howto(...steps: (Child | Child[])[]): HTMLElement {
  // a step that was not decided (`cond && [...]`), or decided empty, is skipped rather than
  // numbered: an empty li would still count, and leave a blank circle in the list
  const real = steps.filter((s) => s !== null && s !== undefined && s !== false && !(Array.isArray(s) && s.length === 0));
  return h('ol', { class: 'howto' }, ...real.map((step) => h('li', null, h('span', null, ...(Array.isArray(step) ? step : [step])))));
}

export type LobbyKitOptions = {
  send: (msg: LobbyOut) => void;
  /** This screen's memory of "just watch" (`client/watch.ts`). */
  watching: { set(on: boolean): void };
  /** The click sound. */
  pop: () => void;
  /** On the start button. */
  startLabel: string;
  /** What a bot is called on its buttons ("Spoonbot"). */
  botLabel: string;
  minPlayers: number;
  maxPlayers: number;
  /** Draw a "?" for each player still needed before the game can start. */
  emptySeats?: boolean;
  /** How far a name note may lean, in degrees. */
  tilt?: number;
  /**
   * For a game drawn with WebGL: whether this screen can (asking makes the page's context and
   * shader here, in the lobby, and not in the round's first frame). Gives `gl`.
   */
  gl?: { can: () => boolean };
};

/** A name note: the player's name with what they are (you, host, bot). */
export function playerNote(p: Seat, selfId: string, hostId: string | null, maxTilt = 4): HTMLElement {
  return h(
    'div',
    { class: 'note', style: `--c:${p.color};--tilt:${tilt(p.id, maxTilt)}deg` },
    h('span', { class: 'note-name' }, p.name),
    h('span', { class: 'tags' }, p.id === selfId && h('i', { class: 'tag you' }, 'you'), p.id === hostId && h('i', { class: 'tag' }, 'host'), p.bot && h('i', { class: 'tag' }, 'bot')),
  );
}

/**
 * Builds the elements; the game lays them out among its own (settings, how to play) and calls
 * `update` on every state change, which hands back the seated players. Put `hostRow` (the bot ±
 * buttons, − on the left) directly under the title, above `notes`: the list grows and shrinks,
 * the buttons must not move.
 */
export function lobbyKit(opts: LobbyKitOptions) {
  const { send, pop } = opts;
  const notes = h('div', { class: 'notes' });
  const status = h('p', { class: 'lobby-status' });
  const start = h('button', { class: 'btn primary big', type: 'button', onclick: () => (pop(), send({ type: 'start' })) }, opts.startLabel);
  const addBot = h('button', { class: 'btn', type: 'button', onclick: () => (pop(), send({ type: 'addBot' })) }, `+ ${opts.botLabel}`);
  const removeBot = h('button', { class: 'btn', type: 'button', onclick: () => send({ type: 'removeBot' }) }, `− ${opts.botLabel}`);
  const hostRow = h('div', { class: 'row host-row' }, removeBot, addBot);
  const share = h('p', { class: 'share' }, 'Friends join at ', h('b', null, location.host || 'this address'));
  const tv = watchRow(opts.watching, (on) => send({ type: 'watch', on }));

  return {
    notes,
    status,
    start,
    hostRow,
    share,
    /** The "Watching: …" line and the button to watch or play. */
    tv: tv.els,
    /** In a game drawn with WebGL, a warning on a screen that has none (else null). */
    gl: !opts.gl || opts.gl.can() ? null : h('p', { class: 'lobby-gl' }, NO_GL),
    /** `host`: this screen is the host. `online`: its socket is connected. */
    update<P extends Seat>(s: { players: P[]; selfId: string; hostId: string | null }, host: boolean, online: boolean): P[] {
      tv.update(s.players, s.selfId);
      const seated = s.players.filter((p) => !p.spectator);
      const need = Math.max(0, opts.minPlayers - seated.length);
      notes.replaceChildren(
        ...seated.map((p) => playerNote(p, s.selfId, s.hostId, opts.tilt)),
        ...(opts.emptySeats ? Array.from({ length: need }, () => h('div', { class: 'note empty' }, '?')) : []),
      );
      hostRow.hidden = !host;
      start.hidden = !host;
      start.disabled = need > 0 || !online;
      addBot.disabled = seated.length >= opts.maxPlayers || !online;
      removeBot.disabled = !seated.some((p) => p.bot) || !online;
      return seated;
    },
  };
}
