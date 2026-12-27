/**
 * Every sound in Soft Sounds, made live with WebAudio. No audio files anywhere: pops,
 * droplets, crinkles, ticks and key-notes are filtered noise and oscillators, and the
 * rain bed is a looping noise buffer through a low-pass filter. Nothing leaves the device.
 */
import { savedBits } from '@tggame/base/client/storage';
import {
  clamp01,
  pitchForX,
  slimeFilterFrequency,
  slimeVoiceGain,
  slimeVoiceRate,
} from '../../shared/src/scenes';
import type { LookId } from '../../shared/src/looks/catalogue';

/** The mute switch, kept under `ss-muted`. */
const saved = savedBits('ss');

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** Where every sound goes first: straight on to `master`, or through the look's own colouring. */
let bus: GainNode | null = null;
let look: LookId = 'classic';
let colouring: AudioNode[] = [];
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

/**
 * Sends `from` to the speakers through a limiter, so many sounds at once never pile up loud.
 * A compressor raises everything to make up for what it holds down: the trim after it takes
 * that back, so sounds below the threshold come out as loud as they went in.
 */
export function limitedOutput(ac: BaseAudioContext, from: AudioNode): void {
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  const trim = ac.createGain();
  // The Web Audio spec's make-up gain is (1 / the gain at full scale) ^ 0.6.
  const fullScaleDb = -6 * (1 - 1 / 20);
  trim.gain.value = 10 ** ((fullScaleDb * 0.6) / 20);
  from.connect(limiter).connect(trim).connect(ac.destination);
}

/** The look that is on: the same sounds, heard through felt, through water, or from a tiny toy. */
export function setAudioLook(id: LookId): void {
  look = id;
  colourBus();
}

/** Lay the wires from `bus` to `master` for the look that is on. Every way ends in the limiter. */
function colourBus(): void {
  if (!ctx || !bus || !master) return;
  bus.disconnect();
  for (const n of colouring) n.disconnect();
  colouring = [];
  const filter = (type: BiquadFilterType, hz: number, db = 0): BiquadFilterNode => {
    const f = ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.gain.value = db;
    colouring.push(f);
    return f;
  };
  if (look === 'macro') {
    // Close to the microphone: a little more air on top and body below.
    bus.connect(filter('highshelf', 5200, 4)).connect(filter('lowshelf', 180, 3)).connect(master);
  } else if (look === 'stitched') {
    bus.connect(filter('lowpass', 3400)).connect(filter('lowshelf', 260, 3)).connect(master);
  } else if (look === 'deep') {
    // Under water: dull, with an echo that comes back duller each time.
    const wet = filter('lowpass', 2600);
    const echo = ctx.createDelay(1);
    echo.delayTime.value = 0.31;
    const again = ctx.createGain();
    again.gain.value = 0.42;
    colouring.push(echo, again);
    bus.connect(wet).connect(master);
    wet.connect(echo).connect(filter('lowpass', 1500)).connect(again);
    again.connect(echo);
    again.connect(master);
  } else if (look === 'pocket') {
    // A speaker the size of a coin.
    bus.connect(filter('highpass', 260)).connect(filter('peaking', 1800, 4)).connect(master);
  } else {
    bus.connect(master);
  }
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
    limitedOutput(ctx, master);
    bus = ctx.createGain();
    colourBus();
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
  return !!ctx && !!master && !!bus && !!noiseBuf;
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
  src.connect(filter).connect(g).connect(bus!);
  src.start(t);
  src.stop(t + dur + 0.05);
}

/** A soft oscillator note that glides from `f0` to `f1` and decays. */
function note(wave: OscillatorType, f0: number, f1: number, dur: number, vol: number): void {
  if (!ready()) return;
  if (look === 'pocket') {
    // A toy has one kind of wave. A square one is far louder for its size, so it gets far less.
    wave = 'square';
    vol *= 0.22;
  }
  const t = ctx!.currentTime;
  const osc = ctx!.createOscillator();
  osc.type = wave;
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(bus!);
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

/** A cluster of tiny noise grains — the crunch underneath a crack, or the crinkle of paper. */
function crunchGrains(
  count: number,
  vol: number,
  fMin: number,
  fMax: number,
  windowMs = 110,
  attackMs = 3,
  q = 1.1,
  durMs = 14,
): void {
  if (!ready()) return;
  const t0 = ctx!.currentTime;
  for (let i = 0; i < count; i++) {
    const t = t0 + (Math.random() * Math.random() * windowMs) / 1000;
    const dur = 0.006 + (Math.random() * durMs) / 1000;
    const src = ctx!.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx!.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.value = fMin + Math.random() * (fMax - fMin);
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    // A slower attack than a shell grain: fabric crinkles, it does not click.
    g.gain.exponentialRampToValueAtTime(vol * (0.6 + Math.random() * 0.6), t + attackMs / 1000);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(bus!);
    src.start(t);
    src.stop(t + dur + 0.01);
  }
}

/**
 * The bow's fabric crinkles under a tap or drag: dull, staggered paper grains
 * with a slow attack and a low papery body underneath, so it feels crunchy
 * without the harsh click of a fast, high burst. Kept well below the shell's
 * crack and its bright 1400–4600 Hz grains, so the layers stay distinct.
 */
export function fabricRustle(level: number): void {
  const l = clamp01(level);
  crunchGrains(4 + Math.round(5 * l), 0.06 + 0.08 * l, 600, 2000, 90, 10, 0.55, 22);
  crunchGrains(2 + Math.round(2 * l), 0.05 + 0.05 * l, 280, 650, 60, 12, 0.45, 30);
}

/** A crunchy shell patch breaks: a sharp crack, a low thump, then a grain crunch. */
export function crackAndCrunch(): void {
  burst(0.045, 0.55, 1100, 320, 'bandpass', 1.2);
  note('sine', 190, 55, 0.18, 0.45);
  crunchGrains(5, 0.12, 1400, 4600, 110);
  if (!muted) navigator.vibrate?.(8);
}

/** Dragging on the shell crunches without breaking it — grains only, never a crack. */
export function shellCrunch(level: number): void {
  const l = clamp01(level);
  crunchGrains(3 + Math.round(4 * l), 0.09 + 0.08 * l, 1400, 4600, 100);
}

/**
 * The slime's continuous voice. One looping source — Adrian's recording once it has
 * decoded, looping noise before that — through a bandpass filter and a gain. While
 * the finger is held down, `modulateSlime` turns the knobs: playback rate and filter
 * cutoff follow where the finger is and how fast it moves, gain follows the speed.
 * No grains, no repeated one-shots: a held finger is a held sound, and a released
 * finger fades out. An LFO wobbles the filter slowly so a held still finger still
 * breathes instead of sitting flat.
 */
type SlimeVoice = {
  src: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
};
let slimeVoice: SlimeVoice | null = null;

/** Start the slime voice on a finger landing. Safe to call when already running. */
export function startSlimeVoice(): void {
  if (!ready() || slimeVoice) return;
  const src = ctx!.createBufferSource();
  src.buffer = slapBuf ?? noiseBuf;
  src.loop = true;
  const filter = ctx!.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.1;
  filter.frequency.value = 700;
  const gain = ctx!.createGain();
  gain.gain.value = 0.0001;
  src.connect(filter).connect(gain).connect(bus!);
  const lfo = ctx!.createOscillator();
  lfo.frequency.value = 0.35;
  const lfoGain = ctx!.createGain();
  lfoGain.gain.value = 160;
  lfo.connect(lfoGain).connect(filter.frequency);
  src.start();
  lfo.start();
  slimeVoice = { src, filter, gain, lfo, lfoGain };
  // Fade in gently, so the landing itself never clicks.
  gain.gain.setTargetAtTime(slimeVoiceGain(0.25), ctx!.currentTime, 0.05);
}

/** Turn the slime voice's knobs from a move. Smooth ramps, so it never clicks. */
export function modulateSlime(xFrac: number, speedPxPerSec: number, level: number): void {
  if (!ready() || !slimeVoice) return;
  const t = ctx!.currentTime;
  slimeVoice.gain.gain.setTargetAtTime(slimeVoiceGain(level), t, 0.04);
  slimeVoice.filter.frequency.setTargetAtTime(slimeFilterFrequency(xFrac, speedPxPerSec), t, 0.04);
  slimeVoice.src.playbackRate.setTargetAtTime(slimeVoiceRate(xFrac, speedPxPerSec), t, 0.05);
}

/** Fade the slime voice out and stop it, when the finger lifts or the scene changes. */
export function stopSlimeVoice(): void {
  if (!ctx || !slimeVoice) return;
  const voice = slimeVoice;
  slimeVoice = null;
  voice.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
  window.setTimeout(() => {
    try {
      voice.src.stop();
      voice.lfo.stop();
    } catch {
      /* already stopped */
    }
  }, 300);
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
  rainSrc.connect(filter).connect(rainGain).connect(bus!);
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
