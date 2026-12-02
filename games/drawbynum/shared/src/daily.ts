/** The picture of the day and the streak. Days are the player's own calendar days. */

/** Cells to colour in a day for that day to count. */
export const DAY_GOAL = 25;

/** A whole number that goes up by one each calendar day. `month` is 0 to 11, as `Date` has it. */
export const dayNumber = (year: number, month: number, date: number): number => Math.floor(Date.UTC(year, month, date) / 86_400_000);

/** Which of `n` pictures is today's: each in turn, so none comes round again until all have. */
export const pictureOfDay = (day: number, n: number): number => ((day % n) + n) % n;

export interface Streak {
  /** The last day that counted, and how many in a row that made. */
  last: number;
  count: number;
  /** The day `cells` belongs to, and the cells coloured on it so far. */
  today: number;
  cells: number;
}

export const newStreak = (): Streak => ({ last: -1, count: 0, today: -1, cells: 0 });

/** `n` more cells were coloured on day `today`. Returns true when that made today count. */
export function noteFilled(s: Streak, today: number, n: number): boolean {
  if (s.today !== today) {
    s.today = today;
    s.cells = 0;
  }
  s.cells += n;
  if (s.cells < DAY_GOAL || s.last === today) return false;
  s.count = s.last === today - 1 ? s.count + 1 : 1;
  s.last = today;
  return true;
}

/** The streak to show on day `today`: it is still alive the day after the last one that counted. */
export const streakOn = (s: Streak, today: number): number => (s.last >= today - 1 && s.last <= today ? s.count : 0);

/** Cells coloured so far on day `today`. */
export const cellsOn = (s: Streak, today: number): number => (s.today === today ? s.cells : 0);

/** A saved streak; a fresh one when the text is not a streak. */
export function decodeStreak(text: string | null): Streak {
  try {
    const raw = JSON.parse(text ?? '') as Partial<Streak> | null;
    if (raw && [raw.last, raw.count, raw.today, raw.cells].every((v) => Number.isInteger(v))) {
      return { last: raw.last!, count: raw.count!, today: raw.today!, cells: raw.cells! };
    }
  } catch {
    /* not ours */
  }
  return newStreak();
}
