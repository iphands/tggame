/** Names and colours at a table: one of each per player. Used by the party roster and by the platformers. */
import { pick, type Rng } from './rng.js';

type Named = { id: string; name: string };

/** This player (name compared without regard to case) hosts every game they are in. */
export const HOUSE_HOST = 'easye';

/** `base`, or `base 2`, `base 3`… when somebody other than `except` already has it. Case is ignored. */
export function uniqueName(players: Iterable<Named>, base: string, except?: string): string {
  const taken = new Set<string>();
  for (const p of players) if (p.id !== except) taken.add(p.name.toLowerCase());
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base.slice(0, 13)} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** A bot name nobody at the table has, or `fallback` (made unique) when all are taken. */
export function botName(players: Iterable<Named>, names: readonly string[], fallback: string, rng: Rng): string {
  const all = [...players];
  const taken = new Set(all.map((p) => p.name));
  const free = names.filter((n) => !taken.has(n));
  return uniqueName(all, free.length ? pick(rng, free) : fallback);
}

/** The first colour nobody has; when all are taken they go round again. */
export function freeColor(players: Iterable<{ color: string }>, colors: readonly string[]): string {
  const used = new Set<string>();
  let n = 0;
  for (const p of players) {
    used.add(p.color);
    n++;
  }
  return colors.find((c) => !used.has(c)) ?? colors[n % colors.length];
}
