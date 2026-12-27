import { describe, expect, it } from 'vitest';
import {
  clamp01,
  findScene,
  keyAt,
  keyFrequency,
  pitchForX,
  SCENES,
  SCALE,
  shouldSound,
  speedToLevel,
  hueAt,
  RAINBOW_HUES,
  rainbowCss,
  slimeFilterFrequency,
  slimeVoiceGain,
  slimeVoiceRate,
} from '../shared/src/scenes';

describe('scenes', () => {
  it('has six unique scenes, all with a name and a hint', () => {
    expect(SCENES).toHaveLength(6);
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(6);
    for (const s of SCENES) {
      expect(s.name.length).toBeGreaterThan(0);
      expect(s.hint.length).toBeGreaterThan(0);
    }
  });

  it('findScene falls back to the first scene for an unknown id', () => {
    expect(findScene('nonsense').id).toBe('rain');
    expect(findScene(null).id).toBe('rain');
    expect(findScene('sand').id).toBe('sand');
  });
});

describe('keys', () => {
  it('the scale climbs by ear and stays in a soft range', () => {
    for (let i = 1; i < SCALE.length; i++) expect(SCALE[i]).toBeGreaterThan(SCALE[i - 1]);
    expect(SCALE[0]).toBeGreaterThan(200);
    expect(SCALE[SCALE.length - 1]).toBeLessThan(1300);
  });

  it('keyFrequency clamps out-of-range indexes', () => {
    expect(keyFrequency(-3)).toBe(SCALE[0]);
    expect(keyFrequency(999)).toBe(SCALE[SCALE.length - 1]);
    expect(keyFrequency(4)).toBe(SCALE[4]);
  });

  it('keyAt splits the row evenly and clamps the edges', () => {
    expect(keyAt(0)).toBe(0);
    expect(keyAt(0.999)).toBe(SCALE.length - 1);
    expect(keyAt(1)).toBe(SCALE.length - 1);
    expect(keyAt(-1)).toBe(0);
  });
});

describe('pitches and levels', () => {
  it('pitchForX is exponential and clamped', () => {
    expect(pitchForX(0, 100, 400)).toBe(100);
    expect(pitchForX(1, 100, 400)).toBeCloseTo(400);
    expect(pitchForX(0.5, 100, 400)).toBeCloseTo(200);
    expect(pitchForX(-1, 100, 400)).toBe(100);
    expect(pitchForX(2, 100, 400)).toBeCloseTo(400);
  });

  it('speedToLevel stays quiet for slow touches and saturates at full', () => {
    expect(speedToLevel(0)).toBe(0);
    expect(speedToLevel(450)).toBeCloseTo(0.5);
    expect(speedToLevel(900)).toBe(1);
    expect(speedToLevel(9000)).toBe(1);
    expect(speedToLevel(-50)).toBe(0);
  });

  it('clamp01 keeps values in range', () => {
    expect(clamp01(-0.2)).toBe(0);
    expect(clamp01(1.4)).toBe(1);
    expect(clamp01(0.4)).toBe(0.4);
  });
});

describe('slime', () => {
  it('hueAt wraps in both directions', () => {
    expect(hueAt(0)).toBe(0);
    expect(hueAt(RAINBOW_HUES.length)).toBe(0);
    expect(hueAt(-1)).toBe(322);
    expect(hueAt(1.4)).toBe(32); // fractional steps round to the nearest colour
  });

  it('rainbowCss names the hue', () => {
    expect(rainbowCss(RAINBOW_HUES.length - 1)).toBe('hsl(322, 82%, 60%)');
  });
});

describe('slime voice', () => {
  it('rate rises across the screen and with speed', () => {
    expect(slimeVoiceRate(0, 0)).toBe(0.8);
    expect(slimeVoiceRate(1, 0)).toBeCloseTo(1.15);
    expect(slimeVoiceRate(0, 1200)).toBeCloseTo(1.0);
    expect(slimeVoiceRate(0, 9999)).toBeCloseTo(1.0);
  });

  it('filter opens with position and speed', () => {
    expect(slimeFilterFrequency(0, 0)).toBe(500);
    expect(slimeFilterFrequency(1, 0)).toBe(1200);
    expect(slimeFilterFrequency(0, 1200)).toBe(2300);
    expect(slimeFilterFrequency(1, 1200)).toBe(3000);
  });

  it('gain is quiet when still and louder when moving', () => {
    expect(slimeVoiceGain(0)).toBeCloseTo(0.12);
    expect(slimeVoiceGain(1)).toBeCloseTo(0.62);
    expect(slimeVoiceGain(9)).toBeCloseTo(0.62);
  });
});

describe('sound throttling', () => {
  it('allows the first sound and then enforces the gap', () => {
    expect(shouldSound(-1, 0, 40)).toBe(true);
    expect(shouldSound(100, 139, 40)).toBe(false);
    expect(shouldSound(100, 140, 40)).toBe(true);
    expect(shouldSound(100, 141, 40)).toBe(true);
  });
});
