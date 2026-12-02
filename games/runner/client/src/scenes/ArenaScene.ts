import Phaser from 'phaser';
import { COMBAT, PHYS, RUN } from '../../../shared/src/constants';
import type { Fx, PlayerState } from '../../../shared/src/types';
import { LEVELS, platformPos } from '../../../shared/src/levels';
import { store } from '../store';
import { lerp, lerpPlayer, lerpScroll } from '@tggame/base/client/interp';
import { fireHeld, mergeInput, requests, setTouchControlsVisible, touchInput } from '@tggame/base/platformer/controls';
import { play, setMuted, isMuted } from '@tggame/base/platformer/audio';
import { hexNum } from '@tggame/base/platformer/art/color';
import { LevelView } from '../view/levelView';
import { FighterView, TEXT_RES, ordinal, placeColor } from '../view/fighters';
import { Particles } from '@tggame/base/platformer/particles';
import { view as camView } from './HudScene';
import { setPerfExtra } from '@tggame/base/platformer/perfMeter';
import { showScreen, syncGfxButton, syncMuteButton, syncRestartButton } from '../lobby';
import { prefKey } from '@tggame/base/platformer/prefs';

/** Camera zoom on phone-sized screens (the HUD is unaffected). */
const SMALL_SCREEN_ZOOM = 1.45;

type KeyName = 'left' | 'right' | 'jump' | 'down' | 'fire';

const KEYMAP: Record<KeyName, number[]> = {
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

const ITEM_LABEL: Record<string, [string, string]> = {
  boomstick: ['BOOMSTICK!', '#ffb02e'],
  bombs: ['BOMBS!', '#ff7a5c'],
  shield: ['SHIELD!', '#7fd3ff'],
  shoes: ['SPEED SHOES!', '#3ddc84'],
  life: ['+1 LIFE!', '#ff7fa0'],
  smg: ['SMG!', '#3df2ff'],
  rockets: ['ROCKETS!', '#ff6b4f'],
  railgun: ['☢ RAILGUN ☢', '#ff4fd8'],
};

/** Guns that fire the instant the trigger is pulled, and how long each takes to fire again (ms). */
const QUICK_GUNS: Partial<Record<PlayerState['weapon'], number>> = {
  pistol: COMBAT.pistol.cooldownMs,
  boomstick: COMBAT.boomstick.cooldownMs,
  smg: COMBAT.smg.cooldownMs,
  rockets: COMBAT.rocket.cooldownMs,
};

export class ArenaScene extends Phaser.Scene {
  private level: LevelView | null = null;
  private levelIndex = -1;
  /** Server round counter the world was built for (a restart on the same course still rebuilds). */
  private round = -1;
  /** Interpolated left edge of the course screen. */
  private scrollX = 0;
  private fighters = new Map<string, FighterView>();
  private shots = new Map<number, Phaser.GameObjects.Image>();
  private crates = new Map<number, Phaser.GameObjects.Image>();
  private particles!: Particles;
  private camX = 640;
  private camY = 360;
  private zoom = 1;
  private createdAt = 0;
  private vignette: Phaser.GameObjects.Image | null = null;
  private zoomKick = 0;
  private keys = {} as Record<KeyName, Phaser.Input.Keyboard.Key[]>;
  /** How much of our own runner's place is taken from the platform it rides, as drawn (0 to 1). */
  private ride = 0;
  private rideIdx = -1;
  /** Is the screen's scroll coming from the prediction, what was last drawn, and the easing between. */
  private scrollAhead = false;
  private scrollDrawn: number | null = null;
  private scrollOff = 0;
  /** Our own runner as drawn this frame (predicted), or null. */
  private selfDrawn: PlayerState | null = null;
  /** Sim time of the last shot of ours shown ahead of the server. */
  private ownShotAt = -1e9;
  private prevDown = false;
  private lastFireSent = 0;

  constructor() {
    super('Arena');
  }

  create(): void {
    showScreen('game');
    setTouchControlsVisible(store.touchMode);
    store.fxQueue.length = 0;
    this.fighters = new Map();
    this.shots = new Map();
    this.crates = new Map();
    this.level = null;
    this.levelIndex = -1;
    this.round = -1;
    this.scrollX = 0;
    this.particles = new Particles(this);
    // small screens: the camera zooms in and follows you; the HUD is its own overlay scene
    camView.small = this.scale.displaySize.height < 560;
    this.zoom = 1;
    this.camX = 640;
    this.camY = 360;
    this.cameras.main.setBounds(0, 0, 1280, 720).setZoom(1).centerOn(640, 360);
    this.scene.launch('Hud');

    const kb = this.input.keyboard;
    const onRestart = () => {
      if (store.snapshot?.phase === 'ended') store.client?.send({ type: 'restart' });
    };
    const onMute = () => {
      setMuted(!isMuted());
      syncMuteButton();
    };
    if (kb) {
      for (const name of Object.keys(KEYMAP) as KeyName[]) this.keys[name] = KEYMAP[name].map((c) => kb.addKey(c, true));
      kb.on('keydown-R', onRestart);
      kb.on('keydown-M', onMute);
    }
    this.input.mouse?.disableContextMenu();
    const onDown = () => {
      if (store.touchMode) return; // touch uses the on-screen buttons
      fireHeld.mouse = true;
    };
    const release = () => (fireHeld.mouse = false);
    this.input.on('pointerdown', onDown);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);

    // vignette: one screen-fixed sprite (cheap) instead of a shader pass
    this.vignette = this.add.image(640, 360, 'vignette').setScrollFactor(0).setDepth(95);
    this.createdAt = performance.now();
    const onQuality = () => this.applyQuality();
    window.addEventListener(prefKey('quality'), onQuality);
    const onRenamed = (e: Event) => {
      const { id, name } = (e as CustomEvent<{ id: string; name: string }>).detail;
      this.fighters.get(id)?.rename(name);
    };
    window.addEventListener(prefKey('renamed'), onRenamed);
    this.applyQuality();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener(prefKey('quality'), onQuality);
      window.removeEventListener(prefKey('renamed'), onRenamed);
      kb?.off('keydown-R', onRestart);
      kb?.off('keydown-M', onMute);
      this.input.off('pointerdown', onDown);
      this.input.off('pointerup', release);
      this.input.off('pointerupoutside', release);
      this.teardown();
    });
  }

  private teardown(): void {
    this.input.keyboard?.removeAllKeys(true);
    this.input.keyboard?.clearCaptures();
    for (const f of this.fighters.values()) f.destroy();
    this.fighters.clear();
    this.level?.destroy();
    this.scene.stop('Hud');
    Object.assign(camView, { x: 0, y: 0, w: 1280, h: 720 });
    fireHeld.mouse = false;
  }

  private down(name: KeyName): boolean {
    return this.keys[name]?.some((k) => k.isDown) ?? false;
  }

  update(_time: number, delta: number): void {
    const snap = store.snapshot;
    if (!snap || snap.phase === 'lobby' || !store.joined) {
      this.scene.start('Lobby');
      return;
    }
    if (snap.level !== this.levelIndex || snap.round !== this.round) {
      // new course or a fresh round on the same one: rebuild everything world-side
      for (const f of this.fighters.values()) f.destroy();
      this.fighters.clear();
      for (const s of this.shots.values()) s.destroy();
      this.shots.clear();
      for (const c of this.crates.values()) c.destroy();
      this.crates.clear();
      this.particles.clear();
      this.level?.destroy();
      this.level = new LevelView(this, snap.level);
      this.applyQuality();
      this.levelIndex = snap.level;
      this.round = snap.round;
      store.fxQueue.length = 0;
    }

    this.handleInput();
    syncRestartButton(true);

    // ---- interpolated world state
    const now = performance.now();
    const br = store.buffer.bracket(now);
    const renderT = store.buffer.renderTime(now);
    if (!br) return;
    const { a, b, alpha } = br;
    const prev = new Map(a.players.map((p) => [p.id, p]));
    const players: PlayerState[] = b.players.map((p) => lerpPlayer(prev.get(p.id), p, alpha));
    const simNow = lerp(a.simTimeMs, b.simTimeMs, alpha);
    // the screen scroll is interpolated like everything else (a new round cuts instead of panning back)
    this.scrollX = a.round === b.round ? lerpScroll(a.scrollX, b.scrollX, alpha) : b.scrollX;

    this.predictSelf(players, snap.level, simNow, now, delta);

    this.updateCamera(players, snap.phase, delta);
    this.level!.update(simNow, delta, camView.x, { scrollX: this.scrollX, crumble: b.crumble, boxes: b.boxes, gate: b.gate });
    this.renderFighters(players, simNow, delta);
    this.renderProjectiles(a, b, alpha, delta);
    this.renderCrates(b, simNow);

    while (store.localFx.length) this.handleFx(store.localFx.shift()!);
    while (store.fxQueue.length && store.fxQueue[0].t <= renderT + 20) {
      this.handleFx(store.fxQueue.shift()!.fx);
    }
    this.particles.update(delta);

    // adaptive quality (skip the first seconds: texture baking hitches)
    const nowMs = performance.now();
    if (nowMs - this.createdAt > 2500 && store.quality.sample(this.game.loop.actualFps, nowMs)) {
      this.applyQuality();
      syncGfxButton();
    }
    setPerfExtra(`${store.quality.tier} · ${this.particles.active} fx · ${camView.small ? 'zoom' : 'full'}`);
  }

  /**
   * Apply the current quality tier. No full-screen shader passes: glow comes
   * from additive sprites and the vignette is one overlay sprite.
   */
  private applyQuality(): void {
    const f = store.quality.flags;
    this.particles.mul = f.particleMul;
    this.vignette?.setVisible(f.vignette);
  }

  /**
   * The camera shows the server's scrolling screen. On small screens it zooms
   * in and follows you inside that screen (looking a little further ahead).
   */
  private updateCamera(players: PlayerState[], phase: string, delta: number): void {
    camView.small = this.scale.displaySize.height < 560;
    const left = Math.round(this.scrollX);
    const me = players.find((p) => p.id === store.selfId);
    const follow = camView.small && !!me && me.life === 'alive' && (phase === 'playing' || phase === 'starting');
    const targetZoom = follow ? SMALL_SCREEN_ZOOM : 1;
    const s = Math.min(delta, 50) / 1000;
    this.zoom += (targetZoom - this.zoom) * (1 - Math.exp(-3.5 * s));
    // camX is kept relative to the screen's left edge, so the scroll itself never lags
    let tx = 640;
    let ty = 360;
    if (follow && me) {
      // you run right: keep more of the road ahead in view than behind
      tx = me.x - left + PHYS.playerW / 2 + 110 + Phaser.Math.Clamp(me.vx * 0.18, -60, 90);
      ty = me.y + PHYS.playerH / 2 - 30;
    }
    const f = 1 - Math.exp(-6 * s);
    this.camX += (tx - this.camX) * f;
    this.camY += (ty - this.camY) * f;
    const cam = this.cameras.main;
    this.zoomKick *= Math.exp(-9 * s);
    const z = this.zoom * (1 + this.zoomKick);
    cam.setZoom(z);
    this.vignette?.setScale(1 / z);
    cam.setBounds(left, 0, 1280, 720);
    cam.centerOn(left + this.camX, this.camY);
    // what the HUD and the level view need: the visible world rectangle (bounds-clamped like the camera)
    const w = 1280 / this.zoom;
    const h = 720 / this.zoom;
    camView.w = w;
    camView.h = h;
    camView.x = left + Phaser.Math.Clamp(this.camX - w / 2, 0, 1280 - w);
    camView.y = Phaser.Math.Clamp(this.camY - h / 2, 0, 720 - h);
  }

  // ------------------------------------------------------------ prediction

  /**
   * Our own runner is not drawn from the snapshots like everyone else: it is carried ahead of
   * them through what we have pressed since (`predict.ts`), so it answers at once. The screen
   * goes with it, so the edge that catches stragglers is drawn where the server will have it.
   */
  private predictSelf(players: PlayerState[], level: number, simNow: number, now: number, delta: number): void {
    const edge = store.buffer.simTime(now);
    const pred = edge === null ? null : store.predictor.advance(edge, now);
    const i = pred ? players.findIndex((p) => p.id === store.selfId) : -1;
    const s = Math.min(delta, 50) / 1000;

    // the screen: from the prediction while there is one, from the snapshots otherwise, and
    // eased across whenever it changes hands (a fall, a respawn) so the view never jumps
    const ahead = !!pred && i >= 0;
    const target = ahead ? pred!.scrollX + pred!.errScroll : this.scrollX;
    if (ahead !== this.scrollAhead && this.scrollDrawn !== null && Math.abs(this.scrollDrawn - target) < 400) {
      this.scrollOff = this.scrollDrawn - target;
    }
    this.scrollAhead = ahead;
    this.scrollOff *= Math.exp(-8 * s);
    this.scrollX = this.scrollDrawn = target + this.scrollOff;

    if (!pred || i < 0) {
      this.ride = 0;
      this.selfDrawn = null;
      return;
    }
    // The platforms on screen are a moment behind the one the prediction stands on. While we
    // ride one, draw ourselves by where it is drawn, and ease out of that when we leave it.
    if (pred.platIdx >= 0) {
      this.rideIdx = pred.platIdx;
      this.ride += (1 - this.ride) * (1 - Math.exp(-14 * s));
    } else {
      this.ride *= Math.exp(-6 * s);
    }
    const def = LEVELS[level]?.platforms[this.rideIdx]; // a box (past the platforms) never moves
    const drawn = def ? platformPos(def, simNow) : null;
    const there = drawn ? store.predictor.platAt(this.rideIdx) : null;
    const rx = drawn && there ? (drawn.x - there.x) * this.ride : 0;
    const ry = drawn && there ? (drawn.y - there.y) * this.ride : 0;
    this.selfDrawn = players[i] = {
      ...players[i],
      x: pred.x + pred.errX + rx,
      y: pred.y + pred.errY + ry,
      vx: pred.vx,
      vy: pred.vy,
      face: pred.face,
      grounded: pred.grounded,
      airJumps: pred.airJumps,
    };
  }

  // ------------------------------------------------------------ input

  private handleInput(): void {
    const client = store.client;
    if (!client) return;
    const input = mergeInput({ left: this.down('left'), right: this.down('right'), jump: this.down('jump') }, touchInput);
    // a command is stamped with the tick it is for, so the server does it where our prediction did
    const edge = store.buffer.simTime(performance.now());
    client.sendInput(input, edge === null ? undefined : () => store.predictor.command(input, edge));

    const downNow = this.down('down');
    if ((downNow && !this.prevDown) || requests.drop) {
      client.send({ type: 'drop', ...(edge === null ? {} : store.predictor.command(null, edge)) });
    }
    this.prevDown = downNow;
    requests.drop = false;


    const firing = this.down('fire') || fireHeld.touch || fireHeld.mouse;
    const t = performance.now();
    if (firing && t - this.lastFireSent >= 70) {
      this.lastFireSent = t;
      client.send({ type: 'shoot', ...(edge === null ? {} : store.predictor.stamp(edge)) });
      this.showOwnShot(edge);
    }
  }

  /**
   * The flash and bang of our own gun, the moment the trigger is pulled: the server will fire it
   * a trip from now and tell us a trip after that. Only what a shot looks and sounds like is
   * shown early; the bullet, and what it hits, are the server's to say. Weapons that wind up
   * (bombs, the railgun) already cover the wait with their own wind-up.
   */
  private showOwnShot(edge: number | null): void {
    const snap = store.snapshot;
    const me = this.selfDrawn;
    if (edge === null || !snap || snap.phase !== 'playing' || !me || me.life !== 'alive' || !store.predictor.active) return;
    const cooldown = QUICK_GUNS[me.weapon];
    if (cooldown === undefined) return;
    // shots shown and not yet confirmed have used ammo the snapshot does not know of
    if (me.ammo >= 0 && me.ammo - store.ownShots.length <= 0) return;
    const at = edge + store.predictor.leadMs; // the sim time the server will fire it at
    if (at - Math.max(me.shotAt, this.ownShotAt) < cooldown) return;
    this.ownShotAt = at;
    store.ownShots.push(performance.now());
    const x = me.x + PHYS.playerW / 2 + me.face * (PHYS.playerW / 2 + 6);
    this.handleFx({ k: 'shot', x, y: me.y + PHYS.playerH * 0.45, id: me.id, weapon: me.weapon, face: me.face });
  }

  // ------------------------------------------------------------ world

  private renderFighters(players: PlayerState[], simNow: number, delta: number): void {
    const level = this.level!;
    const groundBelow = (cx: number, feet: number) => level.groundBelow(cx, feet);
    const seen = new Set<string>();
    const topWins = Math.max(0, ...players.map((p) => p.wins));
    for (const p of players) {
      if (p.life === 'waiting') continue;
      seen.add(p.id);
      let v = this.fighters.get(p.id);
      if (!v) {
        v = new FighterView(this, p, p.id === store.selfId);
        this.fighters.set(p.id, v);
      }
      v.leader = topWins > 0 && p.wins === topWins;
      v.update(p, simNow, delta, groundBelow);
      if (p.life === 'alive' && p.shoes && Math.abs(p.vx) > 120 && Math.random() < 0.6) {
        // speed shoes: a green streak off the heels
        this.particles.burst(p.x + PHYS.playerW / 2 - Math.sign(p.vx) * 10, p.y + PHYS.playerH - 4, {
          count: 1,
          colors: [0x3ddc84, 0xeafff2],
          speed: [0, 30],
          life: [180, 340],
          size: [2, 4],
          add: true,
          depth: 8,
        });
      }
      if (p.life === 'alive' && p.launched && Math.hypot(p.vx, p.vy) > 850 && Math.random() < 0.7) {
        this.particles.burst(p.x + PHYS.playerW / 2, p.y + PHYS.playerH / 2, {
          count: 1,
          colors: [0xffffff, hexNum(p.color)],
          speed: [0, 20],
          life: [250, 450],
          size: [3, 5],
          texture: 'puff',
          alpha: 0.6,
          depth: 8,
        });
      }
    }
    for (const [id, v] of this.fighters) {
      if (!seen.has(id)) {
        v.destroy();
        this.fighters.delete(id);
      }
    }
  }

  private renderProjectiles(
    a: { projectiles: { id: number; x: number; y: number }[] },
    b: { projectiles: { id: number; kind: string; x: number; y: number; vx: number; vy: number }[] },
    alpha: number,
    delta: number
  ): void {
    const prev = new Map(a.projectiles.map((p) => [p.id, p]));
    const seen = new Set<number>();
    for (const pr of b.projectiles) {
      seen.add(pr.id);
      const pa = prev.get(pr.id);
      const x = pa ? lerp(pa.x, pr.x, alpha) : pr.x;
      const y = pa ? lerp(pa.y, pr.y, alpha) : pr.y;
      let img = this.shots.get(pr.id);
      if (!img) {
        img = this.add.image(x, y, pr.kind).setDepth(16);
        if (pr.kind !== 'bomb' && pr.kind !== 'rocket') img.setBlendMode(Phaser.BlendModes.ADD);
        this.shots.set(pr.id, img);
      }
      img.setPosition(x, y);
      if (pr.kind === 'bomb') {
        img.rotation += (pr.vx / 160) * (delta / 1000) * 6;
        if (Math.random() < 0.5) {
          this.particles.burst(x + 4, y - 10, { count: 1, colors: [0xffd34d, 0xff7a1a], speed: [10, 60], angle: [-120, -60], life: [150, 300], size: [1, 2], add: true });
        }
      } else {
        img.setRotation(Math.atan2(pr.vy, pr.vx));
        if (pr.kind === 'rocket') {
          const back = Math.atan2(pr.vy, pr.vx) + Math.PI;
          const deg = Phaser.Math.RadToDeg(back);
          this.particles.burst(x + Math.cos(back) * 12, y + Math.sin(back) * 12, { count: 2, colors: [0xffd34d, 0xff7a1a, 0xffffff], speed: [40, 140], angle: [deg - 20, deg + 20], life: [120, 260], size: [2, 3], add: true });
          this.particles.burst(x + Math.cos(back) * 14, y + Math.sin(back) * 14, { count: 1, colors: [0x6b6680, 0x8d88a0], speed: [10, 40], life: [400, 700], size: [5, 8], texture: 'puff', alpha: 0.5, endScale: 1.5, gravity: -40 });
        }
      }
    }
    for (const [id, img] of this.shots) {
      if (!seen.has(id)) {
        img.destroy();
        this.shots.delete(id);
      }
    }
  }

  private renderCrates(b: { crates: { id: number; x: number; y: number; blink: boolean }[] }, simNow: number): void {
    const seen = new Set<number>();
    for (const c of b.crates) {
      seen.add(c.id);
      let img = this.crates.get(c.id);
      if (!img) {
        img = this.add.image(c.x, c.y, 'crate').setOrigin(0).setDepth(6);
        this.crates.set(c.id, img);
      }
      img.setPosition(c.x, c.y - Math.abs(Math.sin(simNow / 300 + c.id)) * 2);
      img.setAlpha(c.blink ? (Math.floor(simNow / 120) % 2 ? 0.3 : 1) : 1);
    }
    for (const [id, img] of this.crates) {
      if (!seen.has(id)) {
        img.destroy();
        this.crates.delete(id);
      }
    }
  }

  // ------------------------------------------------------------ effects

  private ring(x: number, y: number, color: number, size: number, dur: number): void {
    const r = this.add.image(x, y, 'ring').setTint(color).setDepth(25).setScale(0.1).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: r, scale: size / 64, alpha: 0, duration: dur, ease: 'Cubic.easeOut', onComplete: () => r.destroy() });
  }

  private glow(x: number, y: number, color: number, size: number, dur: number): void {
    const g = this.add.image(x, y, 'soft').setTint(color).setDepth(24).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(size, size);
    this.tweens.add({ targets: g, alpha: 0, scale: g.scale * 1.4, duration: dur, onComplete: () => g.destroy() });
  }

  private popup(x: number, y: number, msg: string, color: string, size = 22): void {
    const t = this.add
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
    this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, y: y - 46, alpha: 0, delay: 500, duration: 600, onComplete: () => t.destroy() });
  }

  private handleFx(f: Fx): void {
    const self = 'id' in f && f.id === store.selfId;
    const vol = self ? 1 : 0.55;
    const view = 'id' in f ? this.fighters.get(f.id) : undefined;
    const dust = [0xffffff, 0xe6e0f0, 0xcfc6dc];
    switch (f.k) {
      case 'jump':
        view?.onJump();
        this.particles.burst(f.x, f.y, { count: 5, colors: dust, speed: [30, 90], angle: [-170, -10], life: [200, 380], size: [3, 5], texture: 'puff', alpha: 0.7, gravity: -40 });
        play('jump', vol);
        break;
      case 'airjump':
        view?.onJump();
        this.ring(f.x, f.y, 0xbff4ff, 34, 300);
        this.particles.burst(f.x, f.y, { count: 8, colors: [0xbff4ff, 0xffffff], speed: [60, 160], angle: [20, 160], life: [200, 360], size: [2, 3], add: true });
        play('airjump', vol);
        break;
      case 'land':
        view?.onLand();
        this.particles.burst(f.x, f.y, { count: 8, colors: dust, speed: [40, 140], angle: [-180, 0], life: [220, 420], size: [3, 6], texture: 'puff', alpha: 0.65, drag: 3 });
        play('land', vol * 0.7);
        break;
      case 'bounce':
        view?.onJump();
        this.ring(f.x, f.y, 0xffe066, 60, 350);
        this.particles.burst(f.x, f.y, { count: 14, colors: [0xffe066, 0xffffff, 0xff9f43], speed: [120, 320], angle: [-160, -20], life: [250, 500], size: [2, 4], gravity: 600 });
        play('bounce', vol);
        break;
      case 'hit': {
        view?.onHit(f.power);
        const big = f.power > 900;
        const n = Math.min(30, 6 + Math.floor(f.power / 60));
        this.particles.burst(f.x, f.y, { count: n, colors: [0xffffff, 0xffe066, 0xff9f43], speed: [120, 260 + f.power * 0.3], life: [180, 420], size: [2, 4], add: true, drag: 4 });
        this.glow(f.x, f.y, 0xfff2c0, big ? 110 : 60, 200);
        if (big) this.ring(f.x, f.y, 0xffffff, 70, 260);
        if (f.power > 700) this.cameras.main.shake(big ? 180 : 100, Math.min(0.014, f.power / 120000));
        if (big) this.zoomKick = Math.max(this.zoomKick, 0.025);
        play(big ? 'hitBig' : 'hit', self || f.by === store.selfId ? 1 : 0.6);
        break;
      }
      case 'block':
        this.ring(f.x, f.y, 0x7fd3ff, 50, 260);
        this.particles.burst(f.x, f.y, { count: 10, colors: [0x7fd3ff, 0xffffff], speed: [80, 200], life: [200, 350], size: [2, 3], add: true });
        play('block', vol);
        break;
      case 'shot':
        if (f.weapon === 'bombs') {
          play('throw', vol);
        } else if (f.weapon === 'smg') {
          this.glow(f.x, f.y, 0x3df2ff, 28, 70);
          play('smg', vol * 0.8);
        } else if (f.weapon === 'rockets') {
          this.glow(f.x, f.y, 0xff9a3d, 60, 160);
          this.particles.burst(f.x - f.face * 20, f.y, { count: 8, colors: [0xcfc6dc, 0x8d88a0], speed: [40, 160], angle: f.face > 0 ? [150, 210] : [-30, 30], life: [250, 500], size: [5, 9], texture: 'puff', alpha: 0.6, drag: 3 });
          play('rocket', vol);
        } else {
          this.glow(f.x, f.y, f.weapon === 'boomstick' ? 0xff9a3d : 0xffe066, f.weapon === 'boomstick' ? 70 : 40, 110);
          this.particles.burst(f.x, f.y, { count: f.weapon === 'boomstick' ? 10 : 4, colors: [0xffe066, 0xffffff], speed: [80, 240], angle: f.face > 0 ? [-30, 30] : [150, 210], life: [80, 200], size: [1, 3], add: true });
          if (f.weapon === 'boomstick') this.cameras.main.shake(80, self ? 0.006 : 0.003);
          play(f.weapon === 'boomstick' ? 'boomstick' : 'pistol', vol);
        }
        break;
      case 'charge':
        this.glow(f.x, f.y, 0xff4fd8, 70, 330);
        this.particles.burst(f.x, f.y, { count: 14, colors: [0xff4fd8, 0xffffff, 0x3df2ff], speed: [60, 140], life: [250, 330], size: [1, 2], add: true, drag: 1, gravity: 0 });
        play('charge', self ? 1 : 0.7);
        break;
      case 'beam': {
        const c = hexNum(f.color);
        const g = this.add.graphics().setDepth(26).setBlendMode(Phaser.BlendModes.ADD);
        g.lineStyle(26, c, 0.35).lineBetween(f.x, f.y, f.x2, f.y2);
        g.lineStyle(12, 0xff4fd8, 0.8).lineBetween(f.x, f.y, f.x2, f.y2);
        g.lineStyle(4, 0xffffff, 1).lineBetween(f.x, f.y, f.x2, f.y2);
        this.tweens.add({ targets: g, alpha: 0, duration: 420, ease: 'Cubic.easeIn', onComplete: () => g.destroy() });
        // sparks streaming along the beam
        const n = 24;
        for (let i = 0; i < n; i++) {
          const k = i / n;
          this.particles.burst(f.x + (f.x2 - f.x) * k, f.y + (f.y2 - f.y) * k, { count: 1, colors: [0xffffff, 0xff4fd8, c], speed: [20, 120], life: [200, 500], size: [2, 3], add: true });
        }
        this.glow(f.x, f.y, 0xffffff, 120, 220);
        this.cameras.main.shake(260, 0.02);
        this.cameras.main.flash(90, 255, 120, 230);
        this.zoomKick = Math.max(this.zoomKick, 0.045);
        play('railgun');
        break;
      }
      case 'boom':
        this.glow(f.x, f.y, 0xffb347, f.r * 2.6, 380);
        this.glow(f.x, f.y, 0xffffff, f.r * 1.2, 160);
        this.ring(f.x, f.y, 0xffd166, f.r * 1.1, 420);
        this.particles.burst(f.x, f.y, { count: 30, colors: [0xffd166, 0xff7a1a, 0xff4f2e, 0xffffff], speed: [150, 520], life: [300, 700], size: [2, 5], add: true, drag: 3, gravity: 300 });
        this.particles.burst(f.x, f.y, { count: 14, colors: [0x4b4560, 0x2a2438, 0x6b6680], speed: [40, 140], life: [600, 1100], size: [8, 14], texture: 'puff', alpha: 0.75, gravity: -60, drag: 1.5, endScale: 1.4 });
        this.cameras.main.shake(260, 0.016);
        play('boom');
        break;
      case 'ko': {
        const c = hexNum(f.color);
        const ang = Phaser.Math.RadToDeg(Math.atan2(f.dirY, f.dirX || 0.0001));
        const spread = f.dirX === 0 && f.dirY === 0 ? 180 : 35;
        this.glow(f.x, f.y, c, 260, 500);
        this.glow(f.x, f.y, 0xffffff, 120, 200);
        this.ring(f.x, f.y, c, 150, 600);
        this.particles.burst(f.x, f.y, { count: 46, colors: [c, 0xffffff, 0xffe066], speed: [300, 900], angle: [ang - spread, ang + spread], life: [400, 900], size: [3, 6], add: true, drag: 2.5 });
        this.cameras.main.shake(380, 0.02);
        this.zoomKick = Math.max(this.zoomKick, 0.05);
        this.popup(
          Phaser.Math.Clamp(f.x + f.dirX * 60, camView.x + 80, camView.x + camView.w - 80),
          Phaser.Math.Clamp(f.y + f.dirY * 60, camView.y + 80, camView.y + camView.h - 80),
          f.dirX !== 0 ? 'CAUGHT!' : 'SPLAT!',
          '#ffd166',
          40
        );
        // every lost life costs time at the finish
        this.popup(
          Phaser.Math.Clamp(f.x + f.dirX * 60, camView.x + 80, camView.x + camView.w - 80),
          Phaser.Math.Clamp(f.y + f.dirY * 60, camView.y + 80, camView.y + camView.h - 80) + 38,
          `+${RUN.deathPenaltyMs / 1000}s`,
          '#ff9d99',
          24
        );
        play('ko', self ? 1.2 : 0.9);
        break;
      }
      case 'spawn':
        this.ring(f.x, f.y - PHYS.playerH / 2, 0xffffff, 60, 500);
        this.particles.burst(f.x, f.y - 20, { count: 16, colors: [0xffffff, 0xbff4ff, 0xffe066], speed: [30, 120], angle: [-120, -60], life: [400, 800], size: [2, 3], add: true, gravity: -80 });
        play('spawn', vol);
        break;
      case 'pickup': {
        const [label, color] = ITEM_LABEL[f.item] ?? [f.item, '#ffffff'];
        this.popup(f.x, f.y - 30, label, color);
        this.ring(f.x, f.y, hexNum(color), 50, 350);
        this.particles.burst(f.x, f.y, { count: 14, colors: [hexNum(color), 0xffffff], speed: [80, 220], life: [250, 500], size: [2, 3], add: true });
        play('pickup', vol);
        break;
      }
      case 'arms': {
        // a blue weapon box broke: everyone is holding the same thing now
        const [label, color] = ITEM_LABEL[f.item] ?? [f.item, '#ffffff'];
        this.popup(f.x, f.y - 60, `EVERYONE: ${label}`, color, 34);
        this.ring(f.x, f.y, 0x3d8bff, 220, 500);
        this.glow(f.x, f.y, 0x7fb6ff, 180, 320);
        this.particles.burst(f.x, f.y, { count: 30, colors: [0x3d8bff, 0xcfe6ff, 0xffffff], speed: [120, 520], life: [350, 800], size: [2, 5], add: true, drag: 1.5 });
        play('pickup', 1.1);
        break;
      }
      case 'crate':
        play('crate', 0.5);
        break;
      case 'crumble':
        for (let i = 0; i < 4; i++) {
          this.particles.burst(f.x + (f.w * (i + 0.5)) / 4, f.y + 8, { count: 6, colors: [0xb98a52, 0x8a6440, 0xd9a55b], speed: [20, 120], angle: [40, 140], life: [600, 1100], size: [3, 6], gravity: 900 });
        }
        play('crumble', 0.8);
        break;
      case 'boxhit':
        this.particles.burst(f.x, f.y, { count: 5, colors: [0xffe9b0, 0xc08a4a, 0xffffff], speed: [60, 220], angle: [110, 250], life: [120, 280], size: [1, 3], gravity: 500 });
        this.glow(f.x, f.y, 0xffe9b0, 26, 90);
        play('boxhit', 0.7);
        break;
      case 'boxbreak': {
        const cx = f.x + f.w / 2;
        const cy = f.y + f.h / 2;
        this.particles.burst(cx, cy, { count: 16, colors: [0xc08a4a, 0x7a4a22, 0xe8d2a8, 0xa8733a], speed: [80, 360], angle: [-170, -10], life: [450, 900], size: [3, 7], gravity: 1100 });
        this.particles.burst(cx, cy, { count: 6, colors: [0xe6e0f0, 0xcfc6dc], speed: [20, 80], life: [300, 600], size: [6, 10], texture: 'puff', alpha: 0.6, gravity: -40 });
        this.ring(cx, cy, 0xffe9b0, 60, 260);
        this.cameras.main.shake(70, 0.004);
        play('boxbreak', 0.9);
        break;
      }
      case 'gatebreak': {
        const cx = f.x + f.w / 2;
        for (let y = 60; y <= 560; y += 70) {
          this.particles.burst(cx, y, { count: 14, colors: [0x5f6580, 0xffc23d, 0xc9cee0, 0x14111c], speed: [120, 560], angle: [-150, 60], life: [500, 1100], size: [4, 9], gravity: 1200 });
          this.glow(cx, y, 0xffe9b0, 160, 300);
        }
        this.ring(cx, 380, 0xffe680, 320, 600);
        this.cameras.main.shake(420, 0.02);
        this.cameras.main.flash(120, 255, 240, 200);
        this.zoomKick = Math.max(this.zoomKick, 0.05);
        this.popup(Phaser.Math.Clamp(cx, camView.x + 200, camView.x + camView.w - 200), camView.y + camView.h * 0.36, 'GATE DOWN! GO!', '#7dffb0', 46);
        play('gate');
        break;
      }
      case 'finish': {
        const colors = [0xffd166, 0xff5d5d, 0x4da3ff, 0x3ddc84, 0xffffff, 0xff6bcb];
        this.particles.burst(f.x, f.y - 20, { count: f.place === 1 ? 60 : 30, colors, speed: [160, 620], angle: [-160, -20], life: [700, 1500], size: [3, 6], gravity: 700, drag: 1.2 });
        this.ring(f.x, f.y, 0xffe680, 120, 500);
        this.popup(f.x, f.y - 70, `${ordinal(f.place)}!`, placeColor(f.place), f.place === 1 ? 54 : 38);
        if (f.place === 1) this.cameras.main.flash(140, 255, 230, 150);
        play(f.place === 1 || self ? 'finish' : 'pickup', self ? 1.1 : 0.8);
        break;
      }
    }
  }
}
