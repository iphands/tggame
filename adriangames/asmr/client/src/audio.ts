/**
 * Every sound in Soft Sounds, made live with WebAudio. No audio files anywhere: pops,
 * droplets, crinkles, ticks and key-notes are filtered noise and oscillators, and the
 * rain bed is a looping noise buffer through a low-pass filter. Nothing leaves the device.
 */
import { clamp01, pitchForX, squelchFrequency, stretchFrequency } from '../../shared/src/scenes';

const MUTE_KEY = 'ss-muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let rainGain: GainNode | null = null;
let rainSrc: AudioBufferSourceNode | null = null;
let muted = false;
try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  /* private mode: stay unmuted for the session */
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* private mode: the mute lasts for this visit only */
  }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.02);
}

/** Call from a user gesture — browsers block audio before one. Safe to call repeatedly. */
export function unlockAudio(): void {
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    // One reusable two-second white-noise buffer: every burst and the rain bed play from it.
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  // iPad/WebKit can leave the context 'interrupted' (after a call, Siri, or backgrounding),
  // not just 'suspended' — resume from any state that is not running, on every gesture.
  if (ctx.state !== 'running') void ctx.resume();
}

/** 'locked' before the first touch, then the context's own state: running, suspended, … */
export function audioState(): string {
  return ctx ? ctx.state : 'locked';
}

/** A short droplet-and-pop, so a person can tell at a glance whether sound works at all. */
export function testSound(): void {
  unlockAudio();
  if (muted) setMuted(false);
  droplet(0.35, 0.7);
  window.setTimeout(() => pop(0.6), 180);
  window.setTimeout(() => keyNote(523.25), 380);
}

function ready(): boolean {
  return !!ctx && !!master && !!noiseBuf;
}

/** A short filtered noise burst. The workhorse behind pops, crinkles and ticks. */
function burst(dur: number, vol: number, f0: number, f1: number, type: BiquadFilterType, q: number): void {
  if (!ready()) return;
  const t = ctx!.currentTime;
  const src = ctx!.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx!.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(Math.max(40, f0), t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(master!);
  src.start(t);
  src.stop(t + dur + 0.05);
}

/** A soft oscillator note that glides from `f0` to `f1` and decays. */
function note(wave: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
  if (!ready()) return;
  const t = ctx!.currentTime;
  const osc = ctx!.createOscillator();
  osc.type = wave;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master!);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// ---- the surfaces ---------------------------------------------------------------

/** A bubble pops: a bright crack plus a quick blip, higher toward the right. */
export function pop(xFrac: number): void {
  burst(0.07, 0.5, 2600, 900, 'bandpass', 1.2);
  note('sine', pitchForX(xFrac, 900, 1800), pitchForX(xFrac, 600, 1200), 0.09, 0.28);
  if (!muted) navigator.vibrate?.(6);
}

/** A droplet lands on glass: a clear ping and a faint splash, louder when moving faster. */
export function droplet(xFrac: number, level: number): void {
  const f = pitchForX(xFrac, 700, 1600);
  note('sine', f, f * 0.82, 0.28, 0.12 + 0.2 * clamp01(level));
  burst(0.05, 0.08 + 0.1 * clamp01(level), 3200, 1800, 'highpass', 0.7);
}

/** Paper crinkles under a drag: length and brightness follow the speed of the hand. */
export function crinkle(level: number): void {
  const l = clamp01(level);
  burst(0.06 + 0.1 * l, 0.1 + 0.35 * l, 1200 + 900 * l, 2600 - 600 * l, 'bandpass', 0.6);
}

/** A grain of sand rolls aside: a very short, very quiet tick. */
export function tick(level: number): void {
  burst(0.025, 0.05 + 0.22 * clamp01(level), 3600, 2600, 'highpass', 0.5);
}

/** A poke in the slime: a wet squelch — low gliding note under a soft noise splash. */
export function squelch(xFrac: number, level: number): void {
  const f = squelchFrequency(xFrac);
  note('sine', f, f * 0.55, 0.22, 0.35 + 0.2 * clamp01(level));
  burst(0.12, 0.18 + 0.2 * clamp01(level), 900, 300, 'lowpass', 0.8);
  if (!muted) navigator.vibrate?.(8);
}

/** Stretching the slime: a squeak that climbs with the speed of the drag. */
export function stretch(speedPxPerSec: number): void {
  const f = stretchFrequency(speedPxPerSec);
  note('sine', f * 0.8, f, 0.09, 0.16);
}

/** A wooden key: a warm triangle with a quiet octave above, both decaying softly. */
export function keyNote(freq: number): void {
  note('triangle', freq, freq * 0.995, 0.55, 0.4);
  note('sine', freq * 2, freq * 2, 0.3, 0.12);
  if (!muted) navigator.vibrate?.(4);
}

// ---- the rain bed ---------------------------------------------------------------

/** Start the continuous rain bed, if it is not already running. */
export function startRain(): void {
  if (!ready() || rainSrc) return;
  rainSrc = ctx!.createBufferSource();
  rainSrc.buffer = noiseBuf;
  rainSrc.loop = true;
  const filter = ctx!.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 850;
  rainGain = ctx!.createGain();
  rainGain.gain.value = 0;
  rainSrc.connect(filter).connect(rainGain).connect(master!);
  rainSrc.start();
}

/** Raise or lower the rain bed (0..1). Call it while touching the glass. */
export function setRain(level: number): void {
  if (!ctx || !rainGain) return;
  rainGain.gain.setTargetAtTime(0.32 * clamp01(level), ctx.currentTime, 0.15);
}

/** Fade the rain bed out and stop it, when leaving the scene or the tab hides. */
export function stopRain(): void {
  if (!ctx || !rainSrc || !rainGain) return;
  const src = rainSrc;
  rainSrc = null;
  rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  window.setTimeout(() => {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  }, 500);
}
