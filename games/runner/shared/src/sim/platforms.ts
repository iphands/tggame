/** Platform runtime: motion and crumbling. */
import { PHYS } from '../constants.js';
import { platformPos, type LevelDef } from '../levels.js';
import type { Plat, World } from './model.js';

export { findLanding, isSolid } from '@tggame/base/platformer/sim';

/** Level platforms (same order as level.platforms) followed by one solid plat per box. */
export function buildPlats(level: LevelDef, t: number): Plat[] {
  const plats: Plat[] = level.platforms.map((def) => {
    const pos = platformPos(def, t);
    return {
      def,
      kind: def.kind ?? 'normal',
      x: pos.x,
      y: pos.y,
      prevX: pos.x,
      prevY: pos.y,
      w: def.w,
      h: def.h,
      state: 'solid',
      timer: 0,
    };
  });
  level.boxes.forEach((b, idx) => {
    const hp = b.hp ?? Infinity;
    plats.push({
      def: { x: b.x, y: b.y, w: b.w, h: b.h },
      kind: 'normal',
      x: b.x,
      y: b.y,
      prevX: b.x,
      prevY: b.y,
      w: b.w,
      h: b.h,
      state: 'solid',
      timer: 0,
      box: { idx, hp, max: hp, arms: b.arms === true },
    });
  });
  return plats;
}

/** Indices of the box plats. */
export function solidIndices(plats: Plat[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < plats.length; i++) if (plats[i].box) out.push(i);
  return out;
}

/** Advance platform motion and crumble timers by one tick. */
export function updatePlats(w: World, dtMs: number): void {
  for (let i = 0; i < w.plats.length; i++) {
    const pl = w.plats[i];
    if (pl.box) continue; // boxes never move
    pl.prevX = pl.x;
    pl.prevY = pl.y;
    const pos = platformPos(pl.def, w.t);
    pl.x = pos.x;
    pl.y = pos.y;

    if (pl.kind !== 'crumble') continue;
    if (pl.state === 'shaking') {
      pl.timer += dtMs;
      if (pl.timer >= PHYS.crumbleMs) {
        pl.state = 'gone';
        pl.timer = 0;
        w.fx.push({ k: 'crumble', x: pl.x, y: pl.y, w: pl.w });
        // anyone standing here starts falling
        for (const p of w.players.values()) {
          if (p.platIdx === i) {
            p.grounded = false;
            p.platIdx = -1;
          }
        }
        for (const c of w.crates) if (c.platIdx === i) c.platIdx = -1;
      }
    } else if (pl.state === 'gone') {
      pl.timer += dtMs;
      if (pl.timer >= PHYS.crumbleRespawnMs) {
        pl.state = 'solid';
        pl.timer = 0;
      }
    }
  }
}
