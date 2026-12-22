/** A platformer's DOM overlay: join screen, lobby panels, in-game buttons, connection pill. */
import { gameNightLink } from '../../client/gameNight.js';
import { debugToggle } from '../../client/debugToggle.js';
import { askName } from '../../client/rename.js';
import { getItem, playerName, setItem, setPlayerName } from '../../client/storage.js';
import { applyTextEdit } from '../../client/textedit.js';
import { isMuted, play, setMuted, unlockAudio } from '../audio.js';
import { canFullscreen, enterFullscreen, isFullscreen, isIOS, isStandalone, toggleFullscreen } from '../fullscreen.js';
import { prefKey } from '../prefs.js';
import type { CoreClientMessage } from '../protocol.js';
import { nextSetting, type QualityManager } from '../quality.js';

export type Screen = 'join' | 'lobby' | 'game';

type LobbyPlayer = { id: string; name: string; color: string; bot: boolean; wins: number; kos: number };
type LobbySnapshot = {
  phase: string;
  nextLevel: number;
  autoStartMs: number | null;
  /** Who may start the round, when the game has a host rule; absent when it has none. */
  hostId?: string | null;
  players: LobbyPlayer[];
};
/** The parts of the game's store the overlay reads and writes. */
type LobbyStore<Snap> = {
  conn: string;
  joined: boolean;
  watching: boolean;
  name: string;
  selfId: string | null;
  touchMode: boolean;
  quality: QualityManager;
  client: { send(msg: CoreClientMessage): void; setName(name: string): void } | null;
  snapshot: Snap | null;
};

export type LobbyDeps<Snap extends LobbySnapshot> = {
  store: LobbyStore<Snap>;
  levelCount: number;
  levelAt: (index: number) => { name: string; tagline: string };
  /** Most bodies in a round. */
  capacity: number;
  texts: {
    /** On the connection pill when the server is full. */
    full: string;
    /** The lobby's status line while there is nobody to play against. */
    waiting: string;
  };
  /** What else the game shows in the lobby, on each render that has a snapshot. */
  extra?: (snap: Snap) => void;
};

/** How long the in-game menu stays open when nothing in it is pressed. */
const MENU_OPEN_MS = 5000;

const $ = (id: string) => document.getElementById(id);

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Builds the overlay's functions around the game's store. Nothing is touched until `initLobbyDom`. */
export function platformerLobby<Snap extends LobbySnapshot>(deps: LobbyDeps<Snap>) {
  const { store } = deps;
  // the chip back to the Game Night shelf, when this page is served under it
  const shelf = gameNightLink();
  // the DEBUG switch beside it, on the same screens
  const debug = debugToggle();

  function showScreen(screen: Screen): void {
    $('join')?.classList.toggle('hidden', screen !== 'join');
    $('lobby')?.classList.toggle('hidden', screen !== 'lobby');
    $('game-buttons')?.classList.toggle('hidden', screen === 'join');
    $('game-buttons')?.classList.toggle('in-game', screen === 'game');
    shelf?.el.classList.toggle('hidden', screen === 'game');
    debug?.el.classList.toggle('hidden', screen === 'game');
    if (screen !== 'game') openMenu(false);
    syncRestartButton(screen === 'game');
    syncMuteButton();
  }

  let menuTimer: ReturnType<typeof setTimeout> | undefined;
  /** The in-game buttons, folded behind ☰ on a touch screen. Left open, they fold themselves away again. */
  function openMenu(on: boolean): void {
    clearTimeout(menuTimer);
    $('game-buttons')?.classList.toggle('open', on);
    $('menu-btn')?.setAttribute('aria-expanded', String(on));
    if (on) menuTimer = setTimeout(() => openMenu(false), MENU_OPEN_MS);
  }
  const menuOpen = (): boolean => !!$('game-buttons')?.classList.contains('open');

  /** ↻ only where the server honors it: results screen, countdown, or solo vs bots — and the host's, when the game has a host. */
  function syncRestartButton(inGame: boolean): void {
    const snap = store.snapshot;
    const humans = snap ? snap.players.filter((p) => !p.bot).length : 0;
    const hostOk = !snap || snap.hostId === undefined || snap.hostId === store.selfId;
    const ok = inGame && !!snap && (snap.phase !== 'playing' || humans <= 1) && hostOk;
    $('restart-btn')?.classList.toggle('hidden', !ok);
  }

  function syncGfxButton(): void {
    const b = $('gfx-btn');
    if (!b) return;
    const q = store.quality;
    b.textContent = q.setting === 'auto' ? `✨ AUTO·${q.tier[0].toUpperCase()}` : `✨ ${q.setting.toUpperCase()}`;
  }

  function syncMuteButton(): void {
    const b = $('mute-btn');
    if (b) b.textContent = isMuted() ? '🔇' : '🔊';
  }

  /** Wire lobby buttons. `onJoin` receives the chosen name. */
  function initLobbyDom(onJoin: (name: string, watch?: boolean) => void): void {
    const input = $('name-input') as HTMLInputElement | null;
    if (input) input.value = playerName();
    /** What was typed, kept as the player's name in every game. '' when they left it empty. */
    const typedName = (): string => {
      const name = (input?.value ?? '').trim();
      setPlayerName(name);
      return name;
    };
    // Typing natively would leave "Undo Typing" armed on iPadOS for the whole
    // session (shake / three-finger gestures), so apply the edits ourselves.
    input?.addEventListener('beforeinput', (e) => {
      if (e.isComposing) return;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      const data = e.data ?? e.dataTransfer?.getData('text/plain') ?? null;
      const edit = applyTextEdit(input.value, start, end, e.inputType, data, input.maxLength);
      if (!edit) return;
      e.preventDefault();
      input.value = edit.value;
      input.setSelectionRange(edit.caret, edit.caret);
    });
    // Belt and braces: keep iPadOS's three-finger editing gestures (undo / redo /
    // cut / copy / paste) from firing while several thumbs are on the controls.
    document.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length >= 3 && e.target !== input) e.preventDefault();
      },
      { passive: false },
    );
    $('join-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      unlockAudio();
      if (store.touchMode) void enterFullscreen(); // the PLAY tap is our user gesture
      const name = typedName();
      input?.blur();
      onJoin(name);
    });

    const click = (id: string, fn: () => void) =>
      $(id)?.addEventListener('click', (e) => {
        e.preventDefault();
        unlockAudio();
        play('click');
        fn();
      });
    // optimistic: show the new level immediately; the next snapshot confirms it
    const pick = (dir: 1 | -1) => {
      store.client?.send({ type: 'pickLevel', dir });
      if (store.snapshot) {
        store.snapshot.nextLevel = (store.snapshot.nextLevel + dir + deps.levelCount) % deps.levelCount;
        renderLobby();
      }
    };
    click('lvl-prev', () => pick(-1));
    click('lvl-next', () => pick(1));
    click('bot-add', () => store.client?.send({ type: 'addBot' }));
    click('bot-remove', () => store.client?.send({ type: 'removeBot' }));
    // a screen that only watches (a TV), and the way back
    click('watch-join', () => onJoin(typedName() || 'TV', true));
    click('watch-btn', () => onJoin(store.name, !store.watching));
    click('go-btn', () => store.client?.send({ type: 'restart' }));
    click('restart-btn', () => store.client?.send({ type: 'restart' }));
    click('name-btn', () => {
      const current = store.snapshot?.players.find((p) => p.id === store.selfId)?.name ?? store.name;
      const name = askName(current);
      if (!name) return;
      store.name = name;
      setPlayerName(name);
      setItem(prefKey('name'), name);
      store.client?.setName(name);
      store.client?.send({ type: 'rename', name });
    });
    click('menu-btn', () => openMenu(!menuOpen()));
    // a choice that is made at once closes the menu; the ones you may want to press again keep it open
    for (const id of ['gfx-btn', 'mute-btn']) $(id)?.addEventListener('click', () => menuOpen() && openMenu(true));
    for (const id of ['fs-btn', 'name-btn', 'restart-btn']) $(id)?.addEventListener('click', () => openMenu(false));
    // and so does going back to the fight
    document.addEventListener('pointerdown', (e) => {
      if (menuOpen() && !(e.target as Element | null)?.closest?.('#game-buttons')) openMenu(false);
    });
    click('fs-btn', () => void toggleFullscreen());
    click('gfx-btn', () => {
      const next = nextSetting(store.quality.setting);
      store.quality.set(next);
      setItem(prefKey('gfx'), next);
      syncGfxButton();
      window.dispatchEvent(new Event(prefKey('quality')));
    });
    syncGfxButton();
    const syncFs = () => {
      const b = $('fs-btn');
      if (!b) return;
      b.classList.toggle('hidden', !canFullscreen() || isStandalone());
      b.textContent = isFullscreen() ? '🗗' : '⛶';
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    syncFs();

    // iPhone Safari can't go full screen: point people at "Add to Home Screen"
    const hintDismissed = getItem(prefKey('ios-hint')) === '1';
    if (isIOS() && !isStandalone() && !canFullscreen() && !hintDismissed) $('ios-hint')?.classList.remove('hidden');
    $('ios-hint-close')?.addEventListener('click', () => {
      $('ios-hint')?.classList.add('hidden');
      setItem(prefKey('ios-hint'), '1');
    });

    click('mute-btn', () => {
      setMuted(!isMuted());
      syncMuteButton();
    });

    // and the way back to the Game Night shelf, when there is one
    if (shelf) {
      ($('ui') ?? document.body).append(shelf.el);
      // the DEBUG switch sits under it, on the same screens
      if (debug) ($('ui') ?? document.body).append(debug.el);
      shelf.el.addEventListener('click', () => {
        // the seat is forgotten first: whatever the socket does with the leave, the token is gone
        try {
          sessionStorage.removeItem(prefKey('seat'));
        } catch {
          /* private mode: the seat lasts as long as the page */
        }
        if (store.joined) store.client?.send({ type: 'leave' });
      });
    }

    // Enter starts the round from the lobby — the host's, when the game has a host
    window.addEventListener('keydown', (e) => {
      const snap = store.snapshot;
      if (
        e.key === 'Enter' &&
        store.joined &&
        !store.watching &&
        snap?.phase === 'lobby' &&
        (snap.hostId === undefined || snap.hostId === store.selfId) &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        store.client?.send({ type: 'restart' });
      }
    });
  }

  let rosterKey = '';

  /** Refresh the lobby panels and connection pill from the latest snapshot. */
  function renderLobby(): void {
    const pill = $('conn');
    if (pill) {
      const c = store.conn;
      const show = store.joined && c !== 'connected';
      pill.classList.toggle('hidden', !show);
      pill.textContent = c === 'full' ? deps.texts.full : c === 'connecting' ? 'Connecting…' : 'Reconnecting…';
    }

    document.body.classList.toggle('watching', store.watching);
    const watchBtn = $('watch-btn');
    if (watchBtn) watchBtn.textContent = store.watching ? 'PLAY INSTEAD' : 'JUST WATCH';

    const snap = store.snapshot;
    if (!snap) {
      for (const id of ['go-btn', 'lvl-prev', 'lvl-next', 'bot-add', 'bot-remove']) $(id)?.toggleAttribute('disabled', true);
      return;
    }
    const level = deps.levelAt(snap.nextLevel);
    const nameEl = $('lvl-name');
    if (nameEl && nameEl.textContent !== level.name) {
      nameEl.textContent = level.name;
      $('lvl-tag')!.textContent = level.tagline;
      $('lvl-index')!.textContent = `${snap.nextLevel + 1} / ${deps.levelCount}`;
    }

    const players = snap.players;
    const humans = players.filter((p) => !p.bot).length;
    const bots = players.length - humans;
    const key = `${snap.hostId}|${players.map((p) => `${p.id}${p.name}${p.wins}${p.kos}`).join('|')}`;
    if (key !== rosterKey) {
      rosterKey = key;
      const list = $('roster');
      if (list) {
        list.innerHTML = players
          .map(
            (p) => `<div class="roster-item${p.id === store.selfId ? ' me' : ''}">
              <span class="dot" style="background:${p.color}"></span>
              <span class="rname">${escapeHtml(p.name)}</span>
              ${p.bot ? '<span class="tag bot">BOT</span>' : ''}
              ${p.id === snap.hostId ? '<span class="tag host">HOST</span>' : ''}
              ${p.id === store.selfId ? '<span class="tag you">YOU</span>' : ''}
              <span class="stats">${p.wins ? `🏆${p.wins}` : ''} ${p.kos ? `💥${p.kos}` : ''}</span>
            </div>`
          )
          .join('');
      }
      $('roster-count')!.textContent = `${players.length}/${deps.capacity}`;
    }

    deps.extra?.(snap);

    const status = $('lobby-status');
    if (status) {
      const host = snap.hostId ? players.find((p) => p.id === snap.hostId) : undefined;
      let msg: string;
      if (snap.autoStartMs !== null) msg = `Starting in ${Math.ceil(snap.autoStartMs / 1000)}…`;
      else if (host && host.id !== store.selfId) msg = `Waiting for ${host.name} to start…`;
      else if (players.length < 2) msg = deps.texts.waiting;
      else msg = 'Ready!';
      if (store.watching && snap.autoStartMs === null) msg = players.length ? 'Watching.' : 'Watching. Waiting for players.';
      status.textContent = msg;
    }
    // START is the host's when the game has a host rule: nobody else gets the button
    const goBtn = $('go-btn') as HTMLButtonElement | null;
    if (goBtn && snap.hostId !== undefined) goBtn.classList.toggle('hidden', snap.hostId !== store.selfId);
    // nothing can be sent until the socket is up: don't let clicks vanish
    const offline = store.conn !== 'connected';
    ($('bot-add') as HTMLButtonElement | null)?.toggleAttribute('disabled', offline || players.length >= deps.capacity);
    ($('bot-remove') as HTMLButtonElement | null)?.toggleAttribute('disabled', offline || bots === 0);
    for (const id of ['go-btn', 'lvl-prev', 'lvl-next']) ($(id) as HTMLButtonElement | null)?.toggleAttribute('disabled', offline);
  }

  return { showScreen, syncRestartButton, syncGfxButton, syncMuteButton, initLobbyDom, renderLobby };
}
