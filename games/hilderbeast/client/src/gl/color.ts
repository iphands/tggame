/** A CSS colour as the GPU wants it: red, green, blue and alpha, each 0 to 1 (not premultiplied). */
const known = new Map<string, number[]>();

/**
 * `#rgb`, `#rrggbb`, `rgb(…)`, `rgba(…)`, or the bare `'255,210,63'` the lights are written as.
 * Anything else is white. The same array every time for the same colour: do not write to it.
 */
export function colorOf(css: string): number[] {
  let c = known.get(css);
  if (c) return c;
  c = [1, 1, 1, 1];
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(css.trim());
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (d) => d + d) : hex[1];
    for (let i = 0; i < 3; i++) c[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16) / 255;
  } else {
    const nums = css.match(/-?\d*\.?\d+/g);
    if (nums && nums.length >= 3) {
      for (let i = 0; i < 3; i++) c[i] = Math.max(0, Math.min(1, Number(nums[i]) / 255));
      if (nums.length >= 4) c[3] = Math.max(0, Math.min(1, Number(nums[3])));
    }
  }
  known.set(css, c);
  return c;
}
