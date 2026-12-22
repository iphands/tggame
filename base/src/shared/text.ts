/** Cleaning and comparing the text players type. Runs on the server and in the browser. */

export const NAME_MAX = 16;

export function sanitizeName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  return s.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

/** Clean a typed line (a guess, a chat message): single line, no control characters, at most `max` characters. */
export function sanitizeLine(raw: unknown, max: number): string {
  const s = typeof raw === 'string' ? raw : '';
  return [...s.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, max).join('').trim();
}

/** Letters and digits only, lower case, accents folded: what answers are compared on. */
export function bare(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Plurals that are not made with an "s", by how they end: "feet" also settles "bigfeet", "men" also "snowmen". */
const ODD_PLURALS: readonly (readonly [string, string])[] = [
  ['feet', 'foot'], ['teeth', 'tooth'], ['geese', 'goose'], ['mice', 'mouse'], ['men', 'man'], ['children', 'child'],
  ['people', 'person'], ['oxen', 'ox'], ['dice', 'die'], ['cacti', 'cactus'], ['octopi', 'octopus'],
  ['leaves', 'leaf'], ['loaves', 'loaf'], ['knives', 'knife'], ['wolves', 'wolf'], ['scarves', 'scarf'], ['shelves', 'shelf'],
  ['elves', 'elf'], ['calves', 'calf'], ['halves', 'half'], ['hooves', 'hoof'], ['thieves', 'thief'], ['dwarves', 'dwarf'],
];

/** `w` (already `bare`) and whatever it may be the plural of. */
function singulars(w: string): string[] {
  const out = [w];
  if (w.length > 2 && w.endsWith('s') && !w.endsWith('ss')) out.push(w.slice(0, -1));
  if (/(s|x|z|ch|sh|o)es$/.test(w)) out.push(w.slice(0, -2));
  if (/.ies$/.test(w)) out.push(`${w.slice(0, -3)}y`);
  for (const [many, one] of ODD_PLURALS) if (w.endsWith(many)) out.push(w.slice(0, -many.length) + one);
  return out;
}

/**
 * Every spelling an answer is matched on: letters and digits only, no leading article, as it
 * stands and with its plurals undone. Two answers are the same word when they share one.
 */
export function wordForms(s: string): Set<string> {
  const words = s.split(/[\s-]+/).map(bare).filter(Boolean);
  // only an article standing on its own: the "a" of "ants" and "axes" is theirs
  if (words.length > 1 && /^(the|a|an)$/.test(words[0])) words.shift();
  const forms = new Set(singulars(words.join('')));
  // a plural inside a short answer: "birds nest", "boxes of chocolate". A sentence is no answer.
  if (words.length === 2 || words.length === 3) {
    let joined = [''];
    for (const w of words) joined = joined.flatMap((head) => singulars(w).map((one) => head + one));
    for (const j of joined) forms.add(j);
  }
  forms.delete('');
  return forms;
}

/** Are these the same word? Forgives case, spacing, punctuation, a leading article and one being the plural of the other. */
export function sameWord(a: string, b: string): boolean {
  const x = wordForms(a);
  for (const form of wordForms(b)) if (x.has(form)) return true;
  return false;
}

/**
 * One of `lines` with `{name}` filled in, never the same text as `avoid` (the line said last)
 * unless there is no other.
 */
export function pickLine(lines: readonly string[], name: string, rng: () => number, avoid = ''): string {
  const start = Math.floor(rng() * lines.length);
  for (let k = 0; k < lines.length; k++) {
    const text = lines[(start + k) % lines.length].replaceAll('{name}', name);
    if (text !== avoid) return text;
  }
  return lines[start].replaceAll('{name}', name);
}
