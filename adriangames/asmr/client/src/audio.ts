/**
 * Every sound in Soft Sounds, made live with WebAudio. No audio files anywhere: pops,
 * droplets, crinkles, ticks and key-notes are filtered noise and oscillators, and the
 * rain bed is a looping noise buffer through a low-pass filter. Nothing leaves the device.
 */
import { savedBits } from '@tggame/base/client/storage';
import {
  clamp01,
  crunchCount,
  pitchForX,
  slapFrequency,
  slapGrainDuration,
  slapGrainRate,
  stretchCrunchCount,
  stretchFrequency,
} from '../../shared/src/scenes';

/** The mute switch, kept under `ss-muted`. */
const saved = savedBits('ss');

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let rainGain: GainNode | null = null;
let rainSrc: AudioBufferSourceNode | null = null;
let slapBuf: AudioBuffer | null = null;
let slapLoading = false;
let welcomed = false; // the first unlock plays one soft droplet, so a first touch is never silent
let muted = saved.muted();

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  saved.setMuted(m);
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
  // Resume is asynchronous, so a sound scheduled in the same handler can be lost; once the
  // first resume lands, play one soft droplet as confirmation. No button, no pre-click:
  // the first touch on the surface is enough.
  if (ctx.state !== 'running') {
    void ctx.resume().then(() => {
      if (!welcomed && !muted) {
        welcomed = true;
        droplet(0.3, 0.4);
      }
    });
  }
  loadSlap();
}

/** Fetch and decode the slime slap recording once, from inside a gesture. */
function loadSlap(): void {
  if (!ctx || slapBuf || slapLoading) return;
  slapLoading = true;
  fetch('./sounds/slime-slap.m4a')
    .then((res) => {
      if (!res.ok) throw new Error(`slime slap: ${res.status}`);
      return res.arrayBuffer();
    })
    .then((data) => ctx!.decodeAudioData(data))
    .then((buf) => {
      slapBuf = buf;
    })
    .catch(() => {
      /* keep the synthesised slap as the sound; never break the game for a file */
    })
    .finally(() => {
      slapLoading = false;
    });
}

/** 'locked' before the first touch, then the context's own state: running, suspended, … */
export function audioState(): string {
  return ctx ? ctx.state : 'locked';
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

/**
 * A cluster of crunch grains: short bandpass noise bursts, irregularly spaced and
 * pitched, overlapping over a window of ~150–200 ms, all scheduled against
 * `ctx.currentTime` (no timers). Short, isolated grains read as ticking; a dense,
 * overlapping cluster with grains of 6–20 ms reads as crunch. Grain count is capped,
 * and a lower `Q` keeps each grain broadband instead of whistly.
 */
function crunchGrains(count: number, vol: number, fMin: number, fMax: number, windowMs = 180): void {
  if (!ready()) return;
  const t0 = ctx!.currentTime;
  for (let i = 0; i < count; i++) {
    // Irregular density: exponential-ish spacing, so grains clump and thin out
    // like real fractures instead of arriving like a metronome.
    const t = t0 + (Math.random() * Math.random() * windowMs) / 1000;
    const dur = 0.006 + Math.random() * 0.014;
    const f = fMin + Math.random() * (fMax - fMin);
    const src = ctx!.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx!.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.1;
    filter.frequency.value = f;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * (0.6 + Math.random() * 0.6), t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(master!);
    src.start(t);
    src.stop(t + dur + 0.01);
  }
}

/** A tiny bubble pop: a fast sine pitch-drop, much quieter than a bubble-wrap pop. */
function bubblePop(delay: number, vol: number): void {
  if (!ready()) return;
  const t = ctx!.currentTime + delay;
  const osc = ctx!.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(900 + Math.random() * 500, t);
  osc.frequency.exponentialRampToValueAtTime(320, t + 0.05);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  osc.connect(g).connect(master!);
  osc.start(t);
  osc.stop(t + 0.1);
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

/**
 * A slap in the slime: the slime's poke sound. Built like a wet slap, front to back —
 * a sharp broadband transient (the slap itself), a low thump underneath, a squelchy
 * low-passed tail as the goo settles, a few crunch grains for texture, and a bubble
 * pop. Harder pokes (higher `level`) hit harder and get more crunch.
 */
export function slap(xFrac: number, level: number): void {
  const l = clamp01(level);
  const f = slapFrequency(xFrac);
  burst(0.045, 0.55 + 0.25 * l, 1100, 320, 'bandpass', 1.2); // the slap: sharp, closing fast
  note('sine', 190, 55, 0.18, 0.45 + 0.25 * l); // the thump
  note('sine', f, f * 0.55, 0.22, 0.3 + 0.2 * l); // wet blorp, lower on the left
  burst(0.28, 0.2 + 0.2 * l, 1500, 160, 'lowpass', 0.6); // squelchy tail
  crunchGrains(Math.max(3, Math.round(crunchCount(l) * 0.6)), 0.08 + 0.05 * l, 1400, 4600, 140);
  bubblePop(0.1 + Math.random() * 0.06, 0.12 + 0.08 * l);
  if (!muted) navigator.vibrate?.(8);
}

/**
 * The slime's sound, as Adrian supplied it — but never the whole clip played back.
 * Short grains are cut from the recording at random places and played while the
 * finger moves, so the sound follows the hand instead of repeating. How fast and
 * where you move sets the grain's pitch and length, and how hard you press sets its
 * volume. Until the clip has decoded — or if it never does — the synthesised
 * `slap` / `stretch` play instead.
 */
export function slimeSound(xFrac: number, speedPxPerSec: number, level: number): void {
  if (!ready()) return;
  if (!slapBuf) {
    if (speedPxPerSec > 0) stretch(speedPxPerSec);
    else slap(xFrac, level);
    return;
  }
  const dur = slapGrainDuration(speedPxPerSec);
  const maxStart = Math.max(0, slapBuf.duration - dur - 0.02);
  const t = ctx!.currentTime;
  const src = ctx!.createBufferSource();
  src.buffer = slapBuf;
  src.playbackRate.value = slapGrainRate(xFrac, speedPxPerSec);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35 + 0.45 * clamp01(level), t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(g).connect(master!);
  src.start(t, Math.random() * maxStart, dur + 0.02);
  if (!muted) navigator.vibrate?.(4);
}

/**
 * Stretching the slime: a squeak that climbs with the speed of the drag, under a
 * thinner squish and a few crunch grains — the goo tearing and reforming.
 */
export function stretch(speedPxPerSec: number): void {
  const f = stretchFrequency(speedPxPerSec);
  note('sine', f * 0.8, f, 0.12, 0.12);
  burst(0.16, 0.12, 1300, 420, 'lowpass', 0.6); // goo tearing, not a tick
  crunchGrains(stretchCrunchCount(speedPxPerSec), 0.07, 1100, 4800, 150);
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
