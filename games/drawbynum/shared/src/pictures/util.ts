/** Ways to draw a picture with less typing. */

/** Each row followed by itself backwards: draw the left half of something symmetrical. */
export const mirror = (rows: string[]): string[] => rows.map((r) => r + [...r].reverse().join(''));

/** A picture from a rule: one character per cell, `.` for empty. */
export function paint(w: number, h: number, at: (x: number, y: number) => string): string[] {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => at(x, y)).join(''));
}
