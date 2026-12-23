/**
 * What the two platformers' scenes share: the view rect the camera and the HUD trade, the key
 * map, the effect helpers, and the HUD scene itself. What only one of them knows — its level,
 * its cards, its words — stays in its own files.
 */
import Phaser from 'phaser';
import { play } from '../audio.js';
import { prefKey } from '../prefs.js';

/** Shared between the arena camera and the HUD overlay: the visible world rect. */
export const view = { x: 0, y: 0, w: 1280, h: 720, small: false };

/** Textures are baked at the device resolution, capped at 2 (a test page has no window). */
export const TEXT_RES = Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);

/** The keys every platformer steers with. */
export type KeyName = 'left' | 'right' | 'jump' | 'down' | 'fire';

export const KEYMAP: Record<KeyName, number[]> = {
  left: [Phaser.Input.Keyboard.KeyCodes.LEFT, Phaser.Input.Keyboard.KeyCodes.A],
  right: [Phaser.Input.Keyboard.KeyCodes.RIGHT, Phaser.Input.Keyboard.KeyCodes.D],
  jump: [Phaser.Input.Keyboard.KeyCodes.SPACE, Phaser.Input.Keyboard.KeyCodes.UP, Phaser.Input.Keyboard.KeyCodes.W],
  down: [Phaser.Input.Keyboard.KeyCodes.DOWN, Phaser.Input.Keyboard.KeyCodes.S],
  fire: [
    Phaser.Input.Keyboard.KeyCodes.K,
    Phaser.Input.Keyboard.KeyCodes.J,
    Phaser.Input.Keyboard.KeyCodes.C,
    Phaser.Input.Keyboard.KeyCodes.X,
    Phaser.Input.Keyboard.KeyCodes.F,
  ],
};

// ---- effects (the `ring` and `soft` textures are baked in the game's BootScene)

/** A quick expanding ring: a hit, a power-up, anything that wants a shape. */
export function ring(scene: Phaser.Scene, x: number, y: number, color: number, size: number, dur: number): void {
  const r = scene.add.image(x, y, 'ring').setTint(color).setDepth(25).setScale(0.1).setBlendMode(Phaser.BlendModes.ADD);
  scene.tweens.add({ targets: r, scale: size / 64, alpha: 0, duration: dur, ease: 'Cubic.easeOut', onComplete: () => r.destroy() });
}

/** A soft bloom that fades and swells a little. */
export function glow(scene: Phaser.Scene, x: number, y: number, color: number, size: number, dur: number): void {
  const g = scene.add.image(x, y, 'soft').setTint(color).setDepth(24).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(size, size);
  scene.tweens.add({ targets: g, alpha: 0, scale: g.scale * 1.4, duration: dur, onComplete: () => g.destroy() });
}

/**
 * Light thrown on the platforms round a flash: wide, dim, over them and under the fighters. An
 * extra for the tiers that have light shafts; the flash itself is everyone's.
 */
export function light(scene: Phaser.Scene, x: number, y: number, color: number, size: number, dur: number, alpha = 0.4): void {
  const g = scene.add.image(x, y, 'soft').setTint(color).setDepth(1).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(size, size).setAlpha(alpha);
  scene.tweens.add({ targets: g, alpha: 0, duration: dur, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
}

/** The star at a gun's mouth, pointing the way it fires. */
export function flare(scene: Phaser.Scene, x: number, y: number, face: number, color: number, size: number, dur = 80): void {
  const g = scene.add.image(x, y, 'flare').setOrigin(0.2, 0.5).setTint(color).setDepth(26).setBlendMode(Phaser.BlendModes.ADD).setScale((size / 64) * (face < 0 ? -1 : 1), (size / 64) * (0.8 + Math.random() * 0.5));
  scene.tweens.add({ targets: g, alpha: 0, scaleX: g.scaleX * 0.6, duration: dur, onComplete: () => g.destroy() });
}

/** A word that pops up over the world, rises, and fades. */
export function popup(scene: Phaser.Scene, x: number, y: number, msg: string, color: string, size = 22): void {
  const t = scene.add
    .text(x, y, msg, {
      fontFamily: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
      stroke: '#120a20',
      strokeThickness: 6,
    })
    .setOrigin(0.5)
    .setDepth(60)
    .setResolution(TEXT_RES)
    .setScale(0.4);
  scene.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: t, y: y - 46, alpha: 0, delay: 500, duration: 600, onComplete: () => t.destroy() });
}

// ---- the HUD scene

/** What the HUD scene reads of the snapshot: the clocks it puts on our own timeline. */
export type HudSnap = {
  phase: string;
  countdownMs: number | null;
  timeLeftMs: number | null;
  simTimeMs: number;
  players: { id: string }[];
};

/** The game's HUD, as the scene drives it: cards, the per-frame update, the teardown. */
export type HudDeck<S extends HudSnap> = {
  redrawCards(): void;
  update(snap: S, players: S['players'], selfId: string | null, dtMs: number, view: { x: number; y: number; w: number; h: number }): number | null;
  destroy(): void;
};

/** What the HUD scene reads of the page's store. */
export type HudStore<S extends HudSnap> = {
  touchMode: boolean;
  snapshot: S | null;
  selfId: string | null;
  buffer: { simTime(localNow: number): number | null };
  predictor: { active: boolean; leadMs: number };
};

/**
 * Builds the HUD scene: a scene of its own layered over the arena, so the arena camera can zoom
 * and follow on small screens while the HUD stays put. `store` is the page's store, `durationMs`
 * the match length the countdown hands over to, and `makeHud` the game's own cards.
 */
export function makeHudScene<S extends HudSnap, H extends HudDeck<S>>(deps: {
  store: HudStore<S>;
  durationMs: number;
  makeHud: (scene: Phaser.Scene, touchMode: boolean, scale: number) => H;
}) {
  const { store, durationMs, makeHud } = deps;

  class HudScene extends Phaser.Scene {
    hud!: H;

    constructor() {
      super('Hud');
    }

    create(): void {
      this.hud = makeHud(this, store.touchMode, view.small ? 1.3 : 1);
      const onRenamed = () => this.hud.redrawCards();
      window.addEventListener(prefKey('renamed'), onRenamed);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        window.removeEventListener(prefKey('renamed'), onRenamed);
        this.hud.destroy();
      });
    }

    /**
     * The snapshot's clocks as of the moment our own body is drawn at. It runs ahead of the
     * snapshots (`predict.ts`) and may move the instant the countdown ends there, so the count and
     * the word that ends it have to be shown on that same timeline, not a trip late.
     */
    onOurTimeline(snap: S): S {
      const edge = store.buffer.simTime(performance.now());
      if (edge === null || !store.predictor.active) return snap;
      const ahead = Math.min(750, Math.max(0, edge + store.predictor.leadMs - snap.simTimeMs));
      if (snap.phase === 'starting' && snap.countdownMs !== null) {
        const left = snap.countdownMs - ahead;
        if (left > 0) return { ...snap, countdownMs: left } as S;
        return { ...snap, phase: 'playing', countdownMs: null, timeLeftMs: durationMs } as S;
      }
      if (snap.phase === 'playing' && snap.timeLeftMs !== null) return { ...snap, timeLeftMs: Math.max(0, snap.timeLeftMs - ahead) } as S;
      return snap;
    }

    update(_time: number, delta: number): void {
      const snap = store.snapshot;
      if (!snap) return;
      const tick = this.hud.update(this.onOurTimeline(snap), snap.players, store.selfId, delta, view);
      if (tick !== null) play(tick > 0 ? 'tick' : 'go');
    }
  }

  return HudScene;
}
