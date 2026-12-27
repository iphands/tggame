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
  DEFAULT_SLIME_STEP,
  advanceSlimeStep,
  RAINBOW_HUES,
  rainbowCss,
  continuousHue,
  continuousHueCss,
  easeInOutCubic,
  easeOutCubic,
  lerp,
  splashCount,
  wobbleRadius,
  slimeFilterFrequency,
  slimeVoiceGain,
  slimeVoiceRate,
  BOW_PATCH_COUNT,
  CHARMS,
  CHARM_COUNT_MAX,
  CHARM_COUNT_MIN,
  DEFAULT_CHARM_COUNT,
  SHELL_PATCH_COUNT,
  charmHome,
  charmPlacement,
  clampCharmCount,
  distributeCharms,
  filterCharms,
  bowPeelProgress,
  layerCoverage,
  patchIndexAt,
  slimeBlobGeometry,
  wrapPhase,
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

  it('slime is first, and findScene falls back to it for an unknown id', () => {
    expect(SCENES[0].id).toBe('slime');
    expect(findScene('nonsense').id).toBe('slime');
    expect(findScene(null).id).toBe('slime');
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
    expect(rainbowCss(RAINBOW_HUES.length - 1)).toBe('hsl(322, 70%, 78%)');
  });
});

describe('drawing maths', () => {
  it('lerp clamps t and hits its ends', () => {
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(lerp(10, 20, 0.5)).toBe(15);
    expect(lerp(10, 20, 2)).toBe(20);
  });

  it('easings run 0 to 1 and land softly', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('continuousHue glides between stops and wraps through pink to red', () => {
    expect(continuousHue(0)).toBe(0);
    expect(continuousHue(1)).toBe(32);
    expect(continuousHue(0.5)).toBeCloseTo(16);
    expect(continuousHue(7)).toBe(322);
    expect(DEFAULT_SLIME_STEP).toBe(7); // a fresh slime starts on pastel pink
    expect(continuousHue(DEFAULT_SLIME_STEP)).toBe(322);
    expect(advanceSlimeStep(7, 1, false)).toBe(8);
    expect(advanceSlimeStep(7, 0.06, true)).toBe(7); // locked: the hue stays put
    expect(continuousHue(7.5)).toBeCloseTo(341); // 322 → 360, the short way
    expect(continuousHue(8)).toBeCloseTo(0); // wraps to red
    expect(continuousHue(-1)).toBe(322);
    expect(continuousHue(-0.5)).toBeCloseTo(341);
  });

  it('continuousHue is continuous at every palette seam', () => {
    for (let i = 0; i < RAINBOW_HUES.length; i++) {
      const justBefore = continuousHue(i + 0.999);
      const atStop = continuousHue(i + 1);
      // The gap across the seam must be small, never a jump across the wheel.
      let gap = Math.abs(atStop - justBefore) % 360;
      if (gap > 180) gap = 360 - gap;
      expect(gap).toBeLessThan(2);
    }
  });

  it('continuousHueCss names the gliding hue', () => {
    expect(continuousHueCss(7)).toBe('hsl(322, 70%, 78%)');
  });

  it('wobbleRadius joins at 0 and 2π and stays near its base', () => {
    expect(wobbleRadius(50, 0, 1.2)).toBeCloseTo(wobbleRadius(50, Math.PI * 2, 1.2));
    for (let a = 0; a < Math.PI * 2; a += 0.4) {
      const r = wobbleRadius(50, a, 2.3);
      expect(r).toBeGreaterThanOrEqual(50 * 0.95);
      expect(r).toBeLessThanOrEqual(50 * 1.05);
    }
  });

  it('splashCount is bounded by level', () => {
    expect(splashCount(0)).toBe(2);
    expect(splashCount(1)).toBe(8);
    expect(splashCount(9)).toBe(8);
    expect(splashCount(-1)).toBe(2);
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

describe('wrapped slime', () => {
  it('phase follows the layers: bow first, then shell, then free', () => {
    expect(wrapPhase(BOW_PATCH_COUNT, SHELL_PATCH_COUNT)).toBe('wrapped');
    expect(wrapPhase(1, 0)).toBe('wrapped');
    expect(wrapPhase(0, SHELL_PATCH_COUNT)).toBe('shell');
    expect(wrapPhase(0, 1)).toBe('shell');
    expect(wrapPhase(0, 0)).toBe('free');
  });

  it('slime blob geometry centres on the stage and scales with the smaller side', () => {
    const g = slimeBlobGeometry(400, 600);
    expect(g.cx).toBe(200);
    expect(g.cy).toBeCloseTo(312);
    expect(g.r).toBeCloseTo(136);
    expect(slimeBlobGeometry(80, 80).r).toBe(40); // never vanishes on a tiny stage
  });

  it('patchIndexAt splits the circle evenly and wraps', () => {
    expect(patchIndexAt(200, 100, 200, 200, 8)).toBe(2); // straight up
    expect(patchIndexAt(300, 200, 200, 200, 8)).toBe(4); // straight right
    expect(patchIndexAt(100, 200, 200, 200, 8)).toBe(0); // straight left
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const idx = patchIndexAt(200 + Math.cos(a) * 50, 200 + Math.sin(a) * 50, 200, 200, 10);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(10);
    }
  });

  it('bow peel progress needs a drag and saturates at peeled', () => {
    expect(bowPeelProgress(0, 0)).toBe(0);
    expect(bowPeelProgress(0, 45)).toBeCloseTo(0.5);
    expect(bowPeelProgress(0.6, 90)).toBe(1);
    expect(bowPeelProgress(0.5, -20)).toBeCloseTo(0.5 - 20 / 90);
    expect(bowPeelProgress(0.1, -90)).toBe(0);
  });

  it('charms: thirty-seven unique emoji with names, counts clamped to 1..100', () => {
    expect(CHARMS).toHaveLength(37);
    expect(new Set(CHARMS.map((c) => c.id)).size).toBe(CHARMS.length);
    for (const c of CHARMS) {
      expect(c.emoji.length).toBeGreaterThan(0);
      expect(c.name.length).toBeGreaterThan(0);
    }
    expect(clampCharmCount(0)).toBe(CHARM_COUNT_MIN);
    expect(clampCharmCount(101)).toBe(CHARM_COUNT_MAX);
    expect(clampCharmCount(42)).toBe(42);
    expect(clampCharmCount(NaN)).toBe(DEFAULT_CHARM_COUNT);
  });

  it('filterCharms matches names, keywords and the emoji, case-insensitively', () => {
    expect(filterCharms('')).toHaveLength(CHARMS.length);
    expect(filterCharms('  ')).toHaveLength(CHARMS.length);
    expect(filterCharms('heart').map((c) => c.id)).toEqual([
      'heart',
      'smiling-face',
      'sparkling-heart',
      'growing-heart',
      'blue-heart',
      'orange-heart',
    ]);
    expect(filterCharms('PINK').map((c) => c.id)).toEqual(['heart', 'flower', 'growing-heart']);
    expect(filterCharms('sea').map((c) => c.id)).toEqual(['octopus', 'shell', 'dolphin', 'wave']);
    expect(filterCharms('⭐').map((c) => c.id)).toEqual(['star']);
    expect(filterCharms('no-such-charm')).toEqual([]);
  });

  it('distributeCharms spreads round-robin, shares differ by at most one', () => {
    const spread = distributeCharms(100, 12);
    expect(spread).toHaveLength(100);
    expect(spread[0]).toBe(0);
    expect(spread[12]).toBe(0);
    const counts = spread.reduce<Record<number, number>>((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});
    expect(Math.max(...Object.values(counts)) - Math.min(...Object.values(counts))).toBeLessThanOrEqual(1);
    expect(distributeCharms(5, 0)).toEqual([]);
    expect(distributeCharms(0, 3)).toEqual([]);
  });

  it('charmPlacement stays in the blob and spreads outward; charmHome hits the ellipse', () => {
    let prev = -1;
    for (let i = 0; i < 100; i++) {
      const p = charmPlacement(i, 100);
      expect(p.angle).toBeGreaterThanOrEqual(0);
      expect(p.angle).toBeLessThan(Math.PI * 2);
      expect(p.radiusFrac).toBeGreaterThan(prev);
      expect(p.radiusFrac).toBeLessThanOrEqual(0.92);
      prev = p.radiusFrac;
    }
    expect(charmHome(100, 100, 50, 40, 0, 1)).toEqual({ x: 150, y: 100 });
    expect(charmHome(100, 100, 50, 40, Math.PI / 2, 0.5)).toEqual({ x: 100, y: 120 });
  });

  it('layerCoverage runs 0 to 1 and tolerates an empty layer', () => {
    expect(layerCoverage(0, 8)).toBe(0);
    expect(layerCoverage(4, 8)).toBe(0.5);
    expect(layerCoverage(8, 8)).toBe(1);
    expect(layerCoverage(9, 8)).toBe(1);
    expect(layerCoverage(0, 0)).toBe(1);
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
