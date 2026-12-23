/**
 * How a cat moves, and what the tower does to it: the part of the rules that the server runs, and
 * the page as well, for its own cat, ahead of the server. Pure: no clock and no chance. Both do a
 * tick in the same order: the ledges are put where they are (`setDeck`), the commands due are done
 * (`applyCmd`), the cat goes (`stepCat`).
 *
 * Ducks, cucumbers, water, fans, pigeons, biscuits and what a parcel does are all in here, so they
 * happen at once on a slow line. Only what another player does to a cat (a boop) and what is in a
 * parcel are the server's to say: `hits` goes up when a cat was moved by such a thing.
 */
import { NO_INPUT, applyInput, findLanding, tryDrop, type Input, type MoveState } from '@tggame/base/platformer/sim';
import { BISCUIT, BOX_TICKS, CATNIP, CLIMB, HIT, LASTS, LOAF, PAW, PHYS, POWER, TICK_MS, TOAST, TOWER_W, TUNA } from './constants.js';
import { thingDir, thingH, thingOn, thingX, weightAt, type Deck } from './tower.js';

export type { Input };
/** `x` and `y` are the top left of its body, `y` pointing down; its feet are at `y + PHYS.playerH`. Whatever lasts is the tick it is over at. */
export type Cat = MoveState & {
  life: 'alive';
  /** The ledge it last stood on (or was thrown off), and the one with its box (-1: none yet). */
  last: number;
  box: number;
  /** Sitting in its box. */
  inBox: number;
  /** Thrown: it cannot steer. And: nothing hits it again just yet. */
  stun: number;
  safe: number;
  soaked: number;
  /** What is in its paws. */
  item: number;
  zoom: number;
  tuna: number;
  toast: number;
  loaf: number;
  /** On its way up a thread of yarn, to here. */
  pull: number;
  pullX: number;
  pullY: number;
  paw: number;
  pawNext: number;
  /** How often something the page could not know of has moved it. */
  hits: number;
};

/** What a player does: what they are holding down, a drop through what they stand on, or a paw (`seen`: the tick they saw everybody else at). */
export type Cmd = { k: 'in'; b: number } | { k: 'drop' } | { k: 'paw'; seen?: number };
const LEFT = 1;
const RIGHT = 2;
const JUMP = 4;
export const bitsOf = (i: Input): number => (i.left ? LEFT : 0) | (i.right ? RIGHT : 0) | (i.jump ? JUMP : 0);
export const inputOf = (b: number): Input => ({ left: (b & LEFT) !== 0, right: (b & RIGHT) !== 0, jump: (b & JUMP) !== 0 });

/** What just happened to it: for a sound, a puff, a line in the news. */
export const DID_JUMP = 1;
export const DID_AIR_JUMP = 2;
export const DID_LAND = 4;
export const DID_DROP = 8;
export const DID_BOUNCE = 16;
export const DID_DUCK = 32;
export const DID_CUCUMBER = 64;
export const DID_WATER = 128;
export const DID_PIGEON = 256;
export const DID_STOMP = 512;
export const DID_JEAN = 1024;
export const DID_BISCUIT = 2048;
export const DID_BOX = 4096;
export const DID_BACK = 8192;
export const DID_PAW = 16384;
export const DID_USE = 32768;

export function newCat(x: number, feetY = 0): Cat {
  return {
    x, y: feetY - PHYS.playerH, vx: 0, vy: 0, face: 1, grounded: true, platIdx: 0, coyoteMs: 0, jumpBufferMs: 0, prevJump: false, cuttable: false,
    airJumpsLeft: PHYS.airJumps, dropFrom: -1, dropUntil: 0, prevBottom: feetY, launchUntil: 0, boostUntil: 0, input: { ...NO_INPUT }, life: 'alive',
    last: 0, box: -1, inBox: 0, stun: 0, safe: 0, soaked: 0, item: 0, zoom: 0, tuna: 0, toast: 0, loaf: 0, pull: 0, pullX: 0, pullY: 0, paw: 0, pawNext: 0, hits: 0,
  };
}

/** How high up its feet are. */
export const heightOf = (c: { y: number }): number => 0 - (c.y + PHYS.playerH);
export const middleOf = (c: { x: number }): number => c.x + PHYS.playerW / 2;

/** Do a command. Before the start (`live` false) buttons are only remembered: a jump held down then is not one saved up. */
export function applyCmd(d: Deck, c: Cat, cmd: Cmd, live: boolean): number {
  if (cmd.k === 'in') {
    applyInput(c, inputOf(cmd.b));
    if (!live) c.jumpBufferMs = 0;
    return 0;
  }
  const busy = !live || d.k < c.inBox || d.k < c.stun;
  if (cmd.k === 'drop') return !busy && d.k >= c.tuna && d.k >= c.toast && d.k >= c.pull && tryDrop(d, c) ? DID_DROP : 0;
  if (busy) return 0;
  if (c.item) return useItem(d, c);
  if (d.k < c.pawNext || d.k < c.loaf) return 0;
  c.paw = d.k + PAW.shows;
  c.pawNext = d.k + PAW.again;
  c.vx += c.face * PAW.push;
  return DID_PAW;
}

function useItem(d: Deck, c: Cat): number {
  const { k } = d;
  const what = c.item;
  c.item = 0;
  c.tuna = c.toast = c.pull = 0;
  if (what === CATNIP) c.zoom = k + LASTS.catnip;
  else if (what === TUNA) {
    c.tuna = k + LASTS.tuna;
    leave(c);
  } else if (what === TOAST) {
    c.toast = k + LASTS.toast;
    c.vy = Math.min(c.vy, -260);
    leave(c);
  } else if (what === LOAF) c.loaf = k + LASTS.loaf;
  else throwYarn(d, c);
  return DID_USE;
}

/** Up to the best ledge above, and the thread stays hanging there for whoever is below. */
function throwYarn(d: Deck, c: Cat): void {
  const h = heightOf(c);
  const mid = middleOf(c);
  const far = weightAt(d.tower, h) < 1 ? 800 : 560;
  let best = -1;
  let score = 0;
  d.tower.ledges.forEach((l, i) => {
    const up = l.h - h;
    if (up < 120 || up > far || l.moves || l.kind === 'awning' || l.kind === 'biscuit') return;
    const side = Math.max(0, l.x - mid, mid - l.x - l.w);
    const s = up - side * 0.9;
    if (s > score) [best, score] = [i, s];
  });
  if (best < 0) {
    launch(d, c, 0, 1000, 0);
    return;
  }
  const l = d.tower.ledges[best];
  const x = Math.max(l.x + 26, Math.min(l.x + l.w - 26, mid));
  c.pullX = x - PHYS.playerW / 2;
  c.pullY = -l.h - PHYS.playerH - 4;
  c.pull = d.k + LASTS.pull;
  leave(c);
  d.ropes = [...d.ropes.filter((r) => d.k < r[3] + LASTS.rope).slice(-5), [Math.round(x), l.h, Math.round(h) - 30, d.k + LASTS.unroll]];
}

function leave(c: Cat): void {
  c.grounded = false;
  c.platIdx = -1;
  c.coyoteMs = 0;
  c.jumpBufferMs = 0;
  c.cuttable = false;
}

/** Throw a cat. It gets its second jump back, to save itself with. */
export function launch(d: Deck, c: Cat, vx: number, up: number, stun: number): void {
  c.vx = vx;
  c.vy = -up * Math.sqrt(weightAt(d.tower, heightOf(c)));
  if (vx) c.face = vx > 0 ? -1 : 1;
  c.stun = d.k + stun;
  c.airJumpsLeft = PHYS.airJumps;
  c.toast = c.pull = 0;
  leave(c);
}

/** Into its box again, at the box's own ledge. */
function boxed(d: Deck, c: Cat): void {
  const l = d.tower.ledges[c.box];
  c.x = l.box! - PHYS.playerW / 2;
  c.y = -l.h - PHYS.playerH;
  c.vx = c.vy = 0;
  c.grounded = true;
  c.platIdx = c.last = c.box;
  c.inBox = d.k + BOX_TICKS;
  c.safe = c.inBox + 30;
  c.stun = c.tuna = c.toast = c.pull = c.zoom = c.loaf = 0;
  c.airJumpsLeft = PHYS.airJumps;
  c.jumpBufferMs = 0;
}

export function stepCat(d: Deck, c: Cat): number {
  const { k } = d;
  const s = TICK_MS / 1000;
  const W = PHYS.playerW;
  const H = PHYS.playerH;
  if (k < c.inBox) {
    c.jumpBufferMs = 0;
    return 0;
  }
  if (k < c.pull) return reel(d, c, s);
  let did = 0;
  const weight = weightAt(d.tower, heightOf(c));
  const stunned = k < c.stun;
  const loaf = k < c.loaf;
  const zoom = k < c.zoom ? POWER.zoom : 1;
  const fast = zoom * (loaf ? POWER.loafSpeed : 1);
  const ledge = c.grounded && c.platIdx >= 0 ? d.tower.ledges[c.platIdx] : null;

  // whatever it stands on takes it along, or gives way
  if (ledge) {
    const on = d.plats[c.platIdx];
    c.x += on.x - on.prevX;
    c.y = on.y - H;
    if (on.state === 'gone') leave(c);
  }

  const held = c.input.jump && !stunned;
  if (k < c.tuna) c.vy = -POWER.tuna;
  else if (k < c.toast) {
    const want = held ? -POWER.toastUp : POWER.toastDown;
    c.vy += Math.max(-1500 * s, Math.min(1500 * s, want - c.vy));
  } else {
    // let go of the jump and it is cut short; hold on while coming down and it is a float
    let g: number = PHYS.gravity * weight;
    let maxFall: number = PHYS.maxFallSpeed * Math.sqrt(weight);
    if (c.vy < 0) {
      if (!held && c.cuttable) g += PHYS.jumpCutGravity;
    } else if (held && !loaf) {
      g = PHYS.descendGravity * weight;
      maxFall = PHYS.descendMaxFall;
    }
    // (a float slows a fast fall by degrees: it does not stop it dead)
    c.vy = c.vy > maxFall ? Math.max(maxFall, c.vy - PHYS.gravity * s) : Math.min(c.vy + g * s, maxFall);
  }

  const dir = stunned ? 0 : (c.input.right ? 1 : 0) - (c.input.left ? 1 : 0);
  const wet = !!ledge?.wet && !loaf;
  const top = (c.grounded ? PHYS.maxSpeed * (wet ? PHYS.iceMaxSpeedMul : 1) : PHYS.airMaxSpeed) * fast;
  if (dir !== 0) {
    c.face = dir as 1 | -1;
    const a = (c.grounded ? PHYS.accel * (wet ? PHYS.iceAccelMul : 1) : PHYS.airAccel) * zoom * s;
    if (c.vx * dir < top) c.vx = dir * Math.min(top, c.vx * dir + a);
    else c.vx = dir * Math.max(top, c.vx * dir - a);
  } else if (!stunned) {
    const slow = (c.grounded ? PHYS.friction * (wet ? PHYS.iceFrictionMul : 1) : CLIMB.airFriction) * s;
    c.vx = Math.abs(c.vx) <= slow ? 0 : c.vx - Math.sign(c.vx) * slow;
  }

  // a jump a moment too late, or too early, still counts
  c.coyoteMs = Math.max(0, c.coyoteMs - TICK_MS);
  c.jumpBufferMs = Math.max(0, c.jumpBufferMs - TICK_MS);
  if (c.jumpBufferMs > 0 && !stunned && k >= c.tuna && k >= c.toast) {
    const first = c.grounded || c.coyoteMs > 0;
    if (first || c.airJumpsLeft > 0) {
      c.vy = -(first ? PHYS.jumpVel : PHYS.airJumpVel) * (zoom > 1 ? POWER.zoomJump : 1);
      if (!first) c.airJumpsLeft--;
      leave(c);
      c.cuttable = true;
      did |= first ? DID_JUMP : DID_AIR_JUMP;
    }
  }

  // up somebody's thread of yarn, for as long as jump is held
  if (held && d.ropes.length) {
    const mid = middleOf(c);
    const h = heightOf(c);
    for (const r of d.ropes) {
      if (k < r[3] || k >= r[3] + LASTS.rope || Math.abs(mid - r[0]) > 24 || h < r[2] - 20 || h > r[1]) continue;
      leave(c);
      c.vy = Math.min(c.vy, -POWER.rope);
      c.airJumpsLeft = PHYS.airJumps;
      break;
    }
  }

  const wasGrounded = c.grounded;
  c.prevBottom = c.y + H;
  c.x += c.vx * s;
  if (!loaf) blow(d, c, s);
  if (c.x < 0 || c.x > TOWER_W - W) {
    c.x = c.x < 0 ? 0 : TOWER_W - W;
    // (thrown at a wall, a cat comes off it again)
    c.vx = stunned ? -c.vx * 0.5 : 0;
  }
  c.y += c.vy * s;

  c.grounded = false;
  c.platIdx = -1;
  if (c.vy >= 0) {
    const i = findLanding(d.plats, c.x, W, c.prevBottom, c.y + H, d.t < c.dropUntil ? c.dropFrom : -1);
    if (i >= 0) did |= land(d, c, i, wasGrounded);
  }
  if (k >= c.tuna) did |= meet(d, c);

  if (d.boxes && c.box >= 0 && !c.grounded && c.vy > 0 && heightOf(c) < d.tower.ledges[c.box].h - CLIMB.boxH) {
    boxed(d, c);
    did |= DID_BACK;
  }
  return did;
}

function land(d: Deck, c: Cat, i: number, wasGrounded: boolean): number {
  const l = d.tower.ledges[i];
  let did = 0;
  c.y = d.plats[i].y - PHYS.playerH;
  c.airJumpsLeft = PHYS.airJumps;
  c.last = i;
  c.toast = 0;
  if ((l.kind === 'awning' || l.kind === 'jean') && d.k >= c.loaf) {
    leave(c);
    c.vy = -(l.kind === 'jean' ? HIT.jean : HIT.awning);
    return l.kind === 'jean' ? DID_JEAN : DID_BOUNCE;
  }
  if (!wasGrounded && c.vy > 380) did |= DID_LAND;
  c.vy = 0;
  c.grounded = true;
  c.platIdx = i;
  c.coyoteMs = PHYS.coyoteMs;
  // (a stun without end is the winner's: it is posing)
  if (d.k < c.stun && c.stun < d.k + 1000) c.stun = Math.min(c.stun, d.k + 4);
  if (l.kind === 'biscuit') {
    const at = d.crumbs.get(i);
    if (at === undefined || d.k >= at + BISCUIT.gone) {
      d.crumbs.set(i, d.k + BISCUIT.holds);
      did |= DID_BISCUIT;
    }
  }
  if (l.box !== undefined && (c.box < 0 || l.h > d.tower.ledges[c.box].h)) {
    c.box = i;
    did |= DID_BOX;
  }
  return did;
}

/** Along the thread, through whatever is in the way. */
function reel(d: Deck, c: Cat, s: number): number {
  const dx = c.pullX - c.x;
  const dy = c.pullY - c.y;
  const far = Math.hypot(dx, dy);
  const go = POWER.pull * s;
  c.jumpBufferMs = 0;
  c.airJumpsLeft = PHYS.airJumps;
  c.vx = 0;
  if (far <= go) {
    c.x = c.pullX;
    c.y = c.pullY;
    c.vy = 0;
    c.pull = 0;
    return 0;
  }
  c.x += (dx / far) * go;
  c.y += (dy / far) * go;
  c.vy = (dy / far) * POWER.pull;
  return 0;
}

/** Fans push, and warm air lifts. */
function blow(d: Deck, c: Cat, s: number): void {
  const mid = middleOf(c);
  const h = heightOf(c);
  for (const t of d.tower.things) {
    if (t.kind === 'fan') {
      if (h < t.h - 20 || h > t.h + 105) continue;
      const away = (mid - t.x) * t.dir;
      if (away > 0 && away < t.reach && thingOn(t, d.k)) c.x += t.dir * HIT.fan * (1 - (away / t.reach) * 0.6) * s;
    } else if (t.kind === 'vent') {
      if (Math.abs(mid - t.x) > 52 || h < t.h || h > t.h + t.reach || c.grounded) continue;
      c.vy = Math.max(-HIT.vent, c.vy - 5200 * s);
      c.airJumpsLeft = PHYS.airJumps;
    }
  }
}

/** Whatever it bumps into. */
function meet(d: Deck, c: Cat): number {
  const { k } = d;
  const mid = middleOf(c);
  const h = heightOf(c);
  const loaf = k < c.loaf;
  for (const t of d.tower.things) {
    if (h < t.h - 90 || h > t.h + 130) continue;
    if (t.kind === 'duck' || t.kind === 'pigeon') {
      const x = thingX(t, k);
      const th = thingH(t, k);
      const wide = t.kind === 'duck' ? 42 : 40;
      const tall = t.kind === 'duck' ? 58 : 50;
      if (Math.abs(mid - x) > wide || h > th + tall || h < th - PHYS.playerH + 6) continue;
      if (c.vy > 60 && h > th + tall - 34 - c.vy * 0.02) {
        // on to its head, and up
        leave(c);
        c.vy = -HIT.stomp;
        c.airJumpsLeft = PHYS.airJumps;
        c.safe = Math.max(c.safe, k + 14);
        return DID_STOMP;
      }
      if (k < c.safe || loaf) continue;
      const hit = t.kind === 'duck' ? HIT.duck : HIT.pigeon;
      const away = t.kind === 'duck' ? (mid < x ? -1 : 1) : thingDir(t, k);
      launch(d, c, away * hit.vx, hit.vy, hit.stun);
      c.safe = k + HIT.safe;
      return t.kind === 'duck' ? DID_DUCK : DID_PIGEON;
    }
    if (k < c.safe || loaf) continue;
    if (t.kind === 'cucumber') {
      if (Math.abs(mid - t.x) > 46 || Math.abs(h - t.h) > 16) continue;
      // which way it leaps is anybody's guess, but everybody's the same
      launch(d, c, HIT.cucumber.vx * ((k * 7 + Math.round(t.h)) % 11 < 5 ? -1 : 1), HIT.cucumber.vy, HIT.cucumber.stun);
      c.safe = k + HIT.safe;
      return DID_CUCUMBER;
    }
    if (t.kind === 'sprinkler') {
      if (!thingOn(t, k) || Math.abs(mid - t.x) > 74 || h < t.h - 12 || h > t.h + 78) continue;
      launch(d, c, (mid < t.x ? -1 : 1) * HIT.water.vx, HIT.water.vy, HIT.water.stun);
      c.safe = k + HIT.safe;
      c.soaked = k + 200;
      return DID_WATER;
    }
  }
  return 0;
}
