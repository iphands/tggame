/**
 * The page around a party game: the join screen, the socket, which screen is showing, the header
 * with its menu, and going back to the join screen. Every party game's `index.html` has the same
 * elements for these (`join`, `game`, `screen`, `join-form`, `name`, `join-error`, `progress`,
 * `conn`, `mute`, `menu`, `menu-pop`, `rename`, `leave`, `end-game`, `watch`, `connecting`).
 *
 * The game hands over its parts once, here. Its `onMessage` goes to the socket as it is: no
 * message passes through this file on its way to the game.
 */
import { gameNightLink } from '../client/gameNight.js';
import { debugToggle } from '../client/debugToggle.js';
import { reportThrow } from '../client/errors.js';
import { blockTouchZoom } from '../client/noZoom.js';
import { trackTall } from '../client/tall.js';
import { SocketClient, type ConnectionStatus } from '../client/net.js';
import { askName } from '../client/rename.js';
import { playerName, setPlayerName } from '../client/storage.js';
import { NAME_MAX, sanitizeName } from '../shared/text.js';

/** A mounted screen: `update` is called on every state change while its key stays the same. */
export interface Screen {
  el: HTMLElement;
  update(): void;
  destroy?(): void;
  /**
   * The tab was hidden (`false`) or has come back (`true`). A hidden tab is not a player: its
   * frames stop and its clock goes stale, so a screen that steers something lets go of it here,
   * and starts its clocks again on the way back.
   */
  visible?(on: boolean): void;
}

export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

type LobbyOut = { type: 'rename'; name: string } | { type: 'leave' } | { type: 'abort' };

export type ShellOptions<C extends { type: string }, S extends { type: string }, State extends { phase: string }> = {
  /** The game server's address (the game's `defaultWsUrl`). */
  url: string;
  store: { state: State | null; status: ConnectionStatus };
  /** The store's `wire`, `send`, `me`, `isHost` and `isSeated`. */
  wire: (send: (msg: C) => void, render: () => void) => void;
  send: (msg: C) => void;
  me: () => { name: string } | undefined;
  isHost: () => boolean;
  isSeated: () => boolean;
  saved: { seatName(): string; setSeatName(v: string): void; token(): string | undefined; setToken(v: string | null): void };
  watching: { on(): boolean; set(next: boolean): void; straightIn: boolean };
  audio: { isMuted(): boolean; setMuted(m: boolean): void; unlockAudio(): void; pop(): void };
  /** Everything the server says. The game stores it and calls the shell's `render` itself. */
  onMessage: (msg: S) => void;
  /** Back at the join screen: forget whatever the game keeps besides `store.state`. */
  onReset: () => void;
  /** Which screen the state calls for. A new key tears the old screen down; the same key updates it. */
  screenKey: () => string;
  makeScreen: (key: string) => Screen;
  /** The header's progress label… */
  progress?: (state: State) => string;
  /** …or anything else the game draws in the header on each render. */
  header?: (state: State) => void;
  texts: {
    /** Said on the join screen when the server is full. */
    full: string;
    /** …and when this player was voted out. */
    booted?: string;
    /** Asked before leaving a running game. */
    leave: string;
    /** Asked before the host ends the game for everyone. */
    end: string;
    /** The name of somebody who typed none. */
    defaultName: string;
  };
};

export function partyShell<C extends { type: string }, S extends { type: string }, State extends { phase: string }>(opts: ShellOptions<C, S, State>) {
  const { store, saved, watching, audio, texts } = opts;
  const send = opts.send as unknown as (msg: LobbyOut) => void;

  const joinEl = $('join');
  const gameEl = $('game');
  const screenEl = $('screen');
  const nameInput = $<HTMLInputElement>('name');
  const joinError = $('join-error');
  const progressEl = $('progress');
  const connEl = $('conn');
  const muteBtn = $<HTMLButtonElement>('mute');
  const menuEl = $('menu-pop');

  let client: SocketClient<C, S> | null = null;
  let current: { key: string; screen: Screen } | null = null;
  // the chip back to the Game Night shelf, when this page is served under it
  const shelf = gameNightLink();
  // the DEBUG switch beside it, when there is a shelf (its endpoint lives on the shelf's server)
  const debug = debugToggle();
  const topEl = document.getElementById('top');

  // ---- connection

  function connect(name: string): void {
    client?.disconnect();
    // the name may have been changed on the Game Night page or in another game since this seat was taken
    const renamed = !!saved.token() && saved.seatName() !== name;
    saved.setSeatName(name);
    client = new SocketClient<C, S>({ url: opts.url, name, renamed, token: saved.token, watch: watching.on, onMessage: opts.onMessage, onStatus });
    opts.wire((msg) => client?.send(msg), render);
    client.connect();
  }

  function onStatus(status: ConnectionStatus): void {
    store.status = status;
    if (status === 'full' || status === 'booted') {
      backToJoin(status === 'full' ? texts.full : (texts.booted ?? 'You were asked to leave this table.'));
      return;
    }
    render();
  }

  function backToJoin(error = ''): void {
    client?.disconnect();
    client = null;
    store.state = null;
    opts.onReset();
    joinError.textContent = error;
    render();
  }

  // one listener for the life of the page; whichever screen is up is the one that is told
  document.addEventListener('visibilitychange', () => current?.screen.visible?.(document.visibilityState === 'visible'));

  // ---- rendering

  function render(): void {
    const s = store.state;
    joinEl.hidden = !!s || !!client;
    gameEl.hidden = !s;
    $('connecting').hidden = !!s || !client;
    document.body.dataset.phase = s?.phase ?? 'join';
    // the chip and the DEBUG switch live on the join and lobby screens only: a corner pair on the
    // join screen, and the first items in the header once the lobby is up
    if (shelf) {
      const lobby = s?.phase === 'lobby';
      const spot = lobby && topEl ? topEl : null;
      if (spot) {
        if (shelf.el.parentElement !== spot) spot.prepend(shelf.el);
        shelf.el.classList.add('in-header');
      } else {
        if (shelf.el.parentElement !== document.body) document.body.append(shelf.el);
        shelf.el.classList.remove('in-header');
      }
      shelf.el.hidden = !!s && !lobby;
      if (debug) {
        if (spot) {
          if (debug.el.parentElement !== spot) spot.insertBefore(debug.el, shelf.el.nextSibling);
          debug.el.classList.add('in-header');
        } else {
          if (debug.el.parentElement !== document.body) document.body.append(debug.el);
          debug.el.classList.remove('in-header');
        }
        debug.el.hidden = shelf.el.hidden;
      }
    }
    if (!s) {
      current?.screen.destroy?.();
      current = null;
      return;
    }
    try {
      const key = opts.screenKey();
      if (key !== current?.key) {
        current?.screen.destroy?.();
        current = { key, screen: opts.makeScreen(key) };
        screenEl.replaceChildren(current.screen.el);
        gameEl.dataset.screen = key.split(':')[0];
      }
      current.screen.update();
      if (opts.progress) progressEl.textContent = opts.progress(s);
      opts.header?.(s);
      connEl.hidden = store.status === 'connected';
      connEl.textContent = store.status === 'connecting' ? 'Connecting…' : 'Reconnecting…';
      $('end-game').hidden = !opts.isHost() || s.phase === 'lobby';
    } catch (e) {
      // a screen that throws on the way up would leave the shell half-drawn with the engine's
      // masked one-liner as the only word: caught here it carries its detail to the page's log
      reportThrow(e, 'render');
    }
  }

  // ---- chrome wiring

  function setMuteIcon(): void {
    muteBtn.textContent = audio.isMuted() ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-pressed', String(audio.isMuted()));
  }
  muteBtn.addEventListener('click', () => {
    audio.setMuted(!audio.isMuted());
    setMuteIcon();
    audio.pop();
  });
  setMuteIcon();

  $('menu').addEventListener('click', (e) => {
    e.stopPropagation();
    menuEl.hidden = !menuEl.hidden;
  });
  document.addEventListener('click', () => (menuEl.hidden = true));
  $('rename').addEventListener('click', () => {
    const name = askName(opts.me()?.name ?? playerName());
    if (!name) return;
    setPlayerName(name);
    saved.setSeatName(name);
    client?.setName(name);
    send({ type: 'rename', name });
  });
  $('leave').addEventListener('click', () => {
    const inGame = store.state && store.state.phase !== 'lobby' && opts.isSeated();
    if (inGame && !confirm(texts.leave)) return;
    send({ type: 'leave' });
    saved.setToken(null);
    backToJoin();
  });
  $('end-game').addEventListener('click', () => {
    if (confirm(texts.end)) send({ type: 'abort' });
  });

  if (shelf) {
    document.body.append(shelf.el);
    shelf.el.addEventListener('click', (e) => {
      const s = store.state;
      // the chip only shows on the join and lobby screens: this catches a round dealing under it
      if (s && s.phase !== 'lobby' && opts.isSeated() && !confirm(texts.leave)) {
        e.preventDefault();
        return;
      }
      if (s) send({ type: 'leave' });
      saved.setToken(null);
    });
  }

  document.addEventListener('pointerdown', audio.unlockAudio, { capture: true });
  document.addEventListener('keydown', audio.unlockAudio, { capture: true });
  blockTouchZoom();
  // html.tall: the one-column layout, with a dead band so a browser toolbar cannot flip it (tall.ts)
  trackTall();

  // ---- joining

  function join(watch: boolean): void {
    const typed = sanitizeName(nameInput.value);
    setPlayerName(typed);
    const name = typed || (watch ? 'TV' : texts.defaultName);
    watching.set(watch);
    joinError.textContent = '';
    audio.unlockAudio();
    if (!watch) audio.pop();
    connect(name);
    render();
  }

  nameInput.maxLength = NAME_MAX;
  nameInput.value = playerName();
  $<HTMLFormElement>('join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    join(false);
  });
  // a screen that only watches: a TV in the room
  $('watch').addEventListener('click', () => join(true));

  // A saved seat means a reload mid-game: go straight back in.
  if (saved.token() && saved.seatName()) connect(playerName() || saved.seatName());
  // a TV sent here with ?watch=1 needs nobody to press anything
  else if (watching.straightIn) connect(playerName() || 'TV');
  render();

  return { render, backToJoin };
}
