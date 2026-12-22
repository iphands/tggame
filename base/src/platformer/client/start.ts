/**
 * Starts a platformer's page: touch controls, graphics quality, the socket and joining, the
 * Phaser game. The game's `main.ts` imports its `prefs` first, then calls this with its parts.
 */
import Phaser from 'phaser';
import { getItem, playerName, setItem } from '../../client/storage.js';
import { watchPref } from '../../client/watch.js';
import { unlockAudio } from '../audio.js';
import { initTouchControls, isTouchDevice, setTouchControlsVisible } from '../controls.js';
import { perfEnabled, reportCpu, startPerfMeter } from '../perfMeter.js';
import { prefKey } from '../prefs.js';
import { QualityManager, SETTINGS, type Setting } from '../quality.js';
import { PlatformerClient, type ConnectionStatus } from './net.js';

type StartStore<Snap, Client> = {
  conn: ConnectionStatus;
  selfId: string | null;
  name: string;
  joined: boolean;
  watching: boolean;
  client: Client | null;
  snapshot: Snap | null;
  buffer: { clear(): void };
  fxQueue: unknown[];
  touchMode: boolean;
  quality: QualityManager;
};

export type StartOptions<X extends { type: string }, S extends { type: string }, Snap extends { players: { id: string; name: string }[] }> = {
  /** The game server's address (the game's `defaultWsUrl`). */
  url: string;
  /** `?debug` puts the store on `window` under this name, for poking at from the console. */
  debugName: string;
  store: StartStore<Snap, PlatformerClient<X, S, Snap>>;
  onSnapshot: (snap: Snap) => void;
  resetPrediction: () => void;
  /** The overlay (`platformerLobby`). */
  initLobbyDom: (onJoin: (name: string, watch?: boolean) => void) => void;
  renderLobby: () => void;
  showScreen: (screen: 'join' | 'lobby' | 'game') => void;
  /** Anything the server says besides welcome, snapshots and renames. */
  onOther?: (msg: S) => void;
  /** Boot, lobby, the game itself, then the HUD (which renders above it). */
  scenes: Phaser.Types.Scenes.SceneType[];
};

export function startPlatformer<X extends { type: string }, S extends { type: string }, Snap extends { players: { id: string; name: string }[] }>(
  opts: StartOptions<X, S, Snap>,
): Phaser.Game {
  const { store, renderLobby } = opts;

  store.touchMode = isTouchDevice();
  // graphics quality: ?gfx=high|medium|low|auto overrides the saved setting
  {
    const saved = (getItem(prefKey('gfx')) as Setting | null) ?? 'auto';
    const fromUrl = new URLSearchParams(location.search).get('gfx') as Setting | null;
    const setting = fromUrl && SETTINGS.includes(fromUrl) ? fromUrl : SETTINGS.includes(saved) ? saved : 'auto';
    store.quality = new QualityManager(setting);
  }
  document.body.classList.toggle('touch-mode', store.touchMode);
  initTouchControls(unlockAudio);
  setTouchControlsVisible(false);

  // first gesture anywhere unlocks audio
  for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, unlockAudio, { passive: true });

  try {
    // best effort; the portrait gate covers browsers that refuse
    void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')?.catch(() => {});
  } catch {
    /* unsupported */
  }

  // A hidden tab is not a player: the game loop stops, so nothing would ever tell the server a key
  // came up. Let go of everything; and on the way back, do not replay the effects that piled up.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') store.client?.releaseAll();
    else store.fxQueue.length = 0;
  });

  if (new URLSearchParams(location.search).has('debug')) (window as unknown as Record<string, unknown>)[opts.debugName] = store;

  /** Remembered between visits, and settable with `?watch=1` (a TV then goes straight in). */
  const watching = watchPref(prefKey('').slice(0, -1));

  // the seat token is kept for this tab only: a reload or a reconnect is the same body, and a
  // second tab is a second player
  const seat = (): string | undefined => {
    if (watching.on()) return undefined;
    try {
      return sessionStorage.getItem(prefKey('seat')) ?? undefined;
    } catch {
      return undefined;
    }
  };

  function join(name: string, watch = false): void {
    // giving up a body to watch is leaving: do not leave it standing there for a reconnect
    if (watch && !store.watching) store.client?.send({ type: 'leave' });
    watching.set(watch);
    store.watching = watch;
    store.selfId = null;
    store.name = name;
    store.joined = true;
    // the name may have been changed on the Game Night page or in another game since this seat was taken
    const renamed = !!name && !!seat() && getItem(prefKey('name')) !== name;
    setItem(prefKey('name'), name);
    store.client?.disconnect();
    store.buffer.clear();
    store.snapshot = null;
    const client = new PlatformerClient<X, S, Snap>({
      url: opts.url,
      name,
      renamed,
      watch: watching.on,
      token: seat,
      onWelcome: (id, token) => {
        store.selfId = id || null;
        if (!token) return;
        try {
          sessionStorage.setItem(prefKey('seat'), token);
        } catch {
          /* private mode: the seat lasts as long as the page */
        }
      },
      onOpen: opts.resetPrediction,
      onSnapshot: opts.onSnapshot,
      onRenamed: (id, newName) => {
        // the newest snapshot predates the change: correct it, then tell whatever has the name drawn
        const p = store.snapshot?.players.find((q) => q.id === id);
        if (p) p.name = newName;
        renderLobby();
        window.dispatchEvent(new CustomEvent(prefKey('renamed'), { detail: { id, name: newName } }));
      },
      onOther: opts.onOther,
      onStatus: (s) => {
        store.conn = s;
        renderLobby();
      },
    });
    store.client = client;
    client.connect();
    opts.showScreen('lobby');
  }

  opts.initLobbyDom(join);
  // a TV sent here with ?watch=1 needs nobody to press anything
  if (watching.straightIn) join(playerName() || 'TV', true);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: 1280,
    height: 720,
    parent: 'game-root',
    backgroundColor: '#07041a',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { pixelArt: true, antialias: false },
    audio: { noAudio: true },
    input: { activePointers: 4 },
    scene: opts.scenes,
  });

  // optional on-screen perf meter (?fps=1 to enable, remembered; ?fps=0 to disable)
  if (perfEnabled()) {
    startPerfMeter();
    let t0 = 0;
    game.events.on(Phaser.Core.Events.PRE_STEP, () => (t0 = performance.now()));
    game.events.on(Phaser.Core.Events.POST_RENDER, () => reportCpu(performance.now() - t0));
  }
  return game;
}
