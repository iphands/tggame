/**
 * What makes them look alive and says nothing about the game: squash and stretch, ears, blinks.
 * Springs, stepped once a frame from where everybody is drawn. Nothing here is sent, or asked by
 * any rule. Pure: the time is handed in.
 */
import { CAT, type Kind } from '../../shared/src/constants';
import { ACT_HAPPY, ACT_SLEEP } from '../../shared/src/types';

/** A spring at rest at 0, and how fast it is going. */
type Spring = { at: number; v: number };
const spring = (): Spring => ({ at: 0, v: 0 });
/** On by `dt` ms toward `to`: in small steps, so that a long frame does not fling it. */
function step(s: Spring, to: number, dt: number, stiff: number, damp: number): number {
  let left = Math.min(120, dt);
  while (left > 0) {
    const h = Math.min(8, left) / 1000;
    s.v += ((to - s.at) * stiff - s.v * damp) * h;
    s.at += s.v * h;
    left -= 8;
  }
  return s.at;
}
const within = (x: number, most: number): number => Math.max(-most, Math.min(most, x));
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Eyes shut just now? Every few seconds, for a moment, and now and then twice. */
export function blinking(now: number, seed: number): boolean {
  const every = 3100 + (seed % 7) * 430;
  const t = (now + seed * 977) % every;
  return t < 120 || (t > 240 && t < 340 && Math.floor((now + seed * 977) / every) % 3 === 0);
}

/** The last thing that made a noise. */
export type Heard = { x: number; y: number; at: number };
/** An ear stays turned to a noise for this long. */
const HARK_MS = 1300;

export type PetLook = {
  /** Longer and thinner (above 0), or shorter and fatter (below): a share of its length. */
  stretch: number;
  /** How far each ear is turned from rest, the one on `side` -1 of the portrait first. */
  ears: [number, number];
  blink: boolean;
};

export class PetLife {
  private readonly body = spring();
  private readonly ear: [Spring, Spring] = [spring(), spring()];
  private a: number | null = null;
  private up = 0;

  constructor(private readonly kind: Kind) {}

  frame(p: { x: number; y: number; a: number; up: number; act: number; stride: number; walk: number }, now: number, dt: number, heard: Heard | null, loud: boolean): PetLook {
    const inAir = p.up > 0 && p.up < 1;
    const was = this.up > 0 && this.up < 1;
    // it gathers itself, flies long and thin, and lands in a heap
    if (inAir && !was) this.body.v -= 2.4;
    if (!inAir && was) this.body.v -= 4.4;
    this.up = p.up;
    const stretch = step(this.body, inAir ? 0.17 * Math.sin(p.up * Math.PI) : 0, dt, 380, 15);
    const turned = this.a === null ? 0 : turnTo(this.a, p.a);
    this.a = p.a;
    const asleep = p.act === ACT_SLEEP;
    const hark = heard && !asleep ? Math.max(0, 1 - (now - heard.at) / HARK_MS) : 0;
    const from = heard ? turnTo(p.a, Math.atan2(heard.y - p.y, heard.x - p.x)) : 0;
    const ears = ([-1, 1] as const).map((s, i): number => {
      let to: number;
      if (this.kind === CAT) {
        // his turn like dishes: to the noise, back flat when it is loud, and a flick now and then
        const flick = !asleep && (now + i * 1900) % 4700 < 150 ? 0.3 : 0;
        to = s * ((loud ? 0.42 : 0) + flick) + (hark > 0 ? within(from, 0.42) * Math.min(1, hark * 2) : 0) + (asleep ? s * 0.2 : 0);
      } else {
        // Obie's hang: they swing out with every step, lift at a noise, and fly in a leap
        const flap = p.walk * (0.1 + 0.16 * Math.sin(p.stride * 2 + i * 0.6)) + hark * 0.34 + (inAir ? 0.75 : 0) + (p.act === ACT_HAPPY ? 0.22 + 0.22 * Math.sin(now / 60) : 0);
        to = -s * flap;
        // and are left behind when the head turns
        this.ear[i].v -= turned * 5;
      }
      return within(step(this.ear[i], to, dt, this.kind === CAT ? 420 : 190, this.kind === CAT ? 26 : 9), 1);
    }) as [number, number];
    return { stretch: within(stretch, 0.3), ears, blink: blinking(now, this.kind * 3 + 1) };
  }
}

/** A mouse: a hop of the body when it takes hold of something, or lets go. */
export class MouseLife {
  private readonly body = spring();
  private held = false;

  frame(held: boolean, dt: number): number {
    if (held !== this.held) this.body.v += held ? -5 : 3.6;
    this.held = held;
    return within(step(this.body, 0, dt, 520, 17), 0.3);
  }
}
