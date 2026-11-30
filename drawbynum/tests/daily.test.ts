import { describe, expect, it } from 'vitest';
import { DAY_GOAL, cellsOn, dayNumber, decodeStreak, newStreak, noteFilled, pictureOfDay, streakOn } from '../shared/src/daily';

describe('days', () => {
  it('count up by one across a month and a year', () => {
    expect(dayNumber(2026, 11, 1) - dayNumber(2026, 10, 30)).toBe(1);
    expect(dayNumber(2027, 0, 1) - dayNumber(2026, 11, 31)).toBe(1);
    expect(dayNumber(2028, 2, 1) - dayNumber(2028, 1, 28)).toBe(2);
  });

  it('give each picture a turn before any comes round again', () => {
    const d = dayNumber(2026, 10, 30);
    const seen = new Set(Array.from({ length: 14 }, (_, i) => pictureOfDay(d + i, 14)));
    expect(seen.size).toBe(14);
    expect(pictureOfDay(d + 14, 14)).toBe(pictureOfDay(d, 14));
  });
});

describe('the streak', () => {
  it('counts a day once enough cells are coloured, and only once', () => {
    const s = newStreak();
    expect(noteFilled(s, 100, DAY_GOAL - 1)).toBe(false);
    expect(streakOn(s, 100)).toBe(0);
    expect(cellsOn(s, 100)).toBe(DAY_GOAL - 1);
    expect(noteFilled(s, 100, 1)).toBe(true);
    expect(noteFilled(s, 100, 50)).toBe(false);
    expect(streakOn(s, 100)).toBe(1);
  });

  it('grows on the next day and is still shown before that day is done', () => {
    const s = newStreak();
    noteFilled(s, 100, DAY_GOAL);
    expect(streakOn(s, 101)).toBe(1);
    expect(cellsOn(s, 101)).toBe(0);
    noteFilled(s, 101, 10);
    expect(cellsOn(s, 101)).toBe(10);
    noteFilled(s, 101, DAY_GOAL);
    expect(streakOn(s, 101)).toBe(2);
  });

  it('starts over after a missed day', () => {
    const s = newStreak();
    noteFilled(s, 100, DAY_GOAL);
    noteFilled(s, 101, DAY_GOAL);
    expect(streakOn(s, 103)).toBe(0);
    noteFilled(s, 103, DAY_GOAL);
    expect(streakOn(s, 103)).toBe(1);
  });

  it("does not carry yesterday's cells into today", () => {
    const s = newStreak();
    noteFilled(s, 100, DAY_GOAL - 1);
    expect(noteFilled(s, 101, 1)).toBe(false);
  });

  it('shows nothing when the clock has gone backwards', () => {
    const s = newStreak();
    noteFilled(s, 100, DAY_GOAL);
    expect(streakOn(s, 90)).toBe(0);
  });

  it('survives storage, and rubbish is a fresh start', () => {
    const s = newStreak();
    noteFilled(s, 100, DAY_GOAL);
    expect(decodeStreak(JSON.stringify(s))).toEqual(s);
    expect(decodeStreak(null)).toEqual(newStreak());
    expect(decodeStreak('{"last":"x"}')).toEqual(newStreak());
  });
});
