/** A prize for (nearly) everybody, for something they would rather nobody had counted. */
import type { Standing, Tally } from '../../shared/src/types';

type Prize = { of: (t: Tally) => number; least: number; name: string; why: (n: number) => string };
const s = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
/** The funniest first: a cat gets the first one it is best at. */
const PRIZES: readonly Prize[] = [
  { of: (t) => t.naps, least: 4, name: 'Most Naps', why: (n) => `${s(n, 'second')} of doing nothing, beautifully` },
  { of: (t) => t.cucumbers, least: 1, name: 'Fear of Salad', why: (n) => `met ${s(n, 'cucumber')}, screamed at all` },
  { of: (t) => t.ducks, least: 1, name: 'Vacuumed', why: (n) => `run over by a duck ${s(n, 'time')}` },
  { of: (t) => t.boops, least: 1, name: 'Long Arm of the Paw', why: (n) => `${s(n, 'boop')}, no regrets` },
  { of: (t) => t.booped, least: 1, name: 'Very Boopable Nose', why: (n) => `booped ${s(n, 'time')}` },
  { of: (t) => t.soaked, least: 1, name: 'Dampest Cat', why: (n) => `soaked ${s(n, 'time')}, still furious` },
  { of: (t) => t.pigeons, least: 1, name: 'Bad for Business', why: (n) => `ruined ${s(n, 'pigeon meeting')}` },
  { of: (t) => t.jeans, least: 1, name: 'Friend of Jean Ralphio', why: (n) => `used him as a trampoline ${s(n, 'time')}` },
  { of: (t) => t.biscuits, least: 2, name: 'Crumbs Everywhere', why: (n) => `broke ${s(n, 'biscuit')}` },
  { of: (t) => t.falls, least: 1, name: 'Meant To Do That', why: (n) => `${s(n, 'planned descent')}` },
  { of: (t) => t.parcels, least: 1, name: 'Excellent Shopper', why: (n) => `opened ${s(n, 'parcel')}` },
];
export type Award = { id: string; name: string; why: string };

/** One each at the most, and each prize given once: to whoever has the most of it. */
export function awards(rows: readonly Standing[]): Award[] {
  const out: Award[] = [];
  const has = new Set<string>();
  for (const p of PRIZES) {
    const best = Math.max(p.least, ...rows.map((r) => p.of(r.tally)));
    const r = rows.find((x) => !has.has(x.id) && p.of(x.tally) === best);
    if (!r) continue;
    has.add(r.id);
    out.push({ id: r.id, name: p.name, why: p.why(best) });
  }
  for (const r of rows) if (!has.has(r.id)) out.push({ id: r.id, name: 'Suspiciously Clean', why: 'nothing happened to this cat at all' });
  return out;
}
