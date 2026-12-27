/**
 * Procedural sound via WebAudio: no audio files. The context is created on the first user
 * gesture (browsers block audio before that). Each game builds its own cues from `tone` and
 * `noise`.
 */

export type MuteStore = { muted: () => boolean; setMuted: (m: boolean) => void };

/**
 * Start a context that is not running, from any state it can be woken from. An iPhone or iPad leaves
 * it 'interrupted', not 'suspended', after a call, Siri or a spell in the background. Asking while the
 * call is still going on is refused: that is no error, the next touch asks again.
 */
export function wake(ctx: AudioContext): void {
  if (ctx.state === 'running' || ctx.state === 'closed') return;
  ctx.resume().catch(() => {});
}

/**
 * True while a call or Siri has the sound. The context's clock stands still then, so whatever is asked
 * for would pile up on one moment and go off all at once when the sound is back: drop it instead.
 */
export const interrupted = (ctx: AudioContext): boolean => ctx.state === 'interrupted';

export function createAudio(saved: MuteStore) {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = saved.muted();

  const isMuted = (): boolean => muted;

  function setMuted(m: boolean): void {
    muted = m;
    saved.setMuted(m);
    if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.4, ctx.currentTime, 0.02);
  }

  /** Call from a user gesture. Safe to call repeatedly. */
  function unlockAudio(): void {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.4;
      master.connect(ctx.destination);
    }
    wake(ctx);
  }

  function tone(wave: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    if (!ctx || !master || interrupted(ctx)) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function noise(dur: number, vol: number, f0: number, f1: number): void {
    if (!ctx || !master || interrupted(ctx)) return;
    const t = ctx.currentTime;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(master);
    src.start(t);
  }

  /** Somebody is being told to hurry up: a nudge (1), a honk (2), an air horn (3). */
  function heckle(level: number): void {
    if (level <= 1) return tone('sine', 700, 520, 0.12, 0.3);
    if (level === 2) {
      tone('sawtooth', 311, 300, 0.16, 0.3);
      tone('sawtooth', 311, 300, 0.22, 0.3, 0.2);
      return;
    }
    for (let i = 0; i < 3; i++) {
      tone('sawtooth', 392, 370, 0.2, 0.32, i * 0.22);
      tone('square', 494, 466, 0.2, 0.16, i * 0.22);
    }
  }

  /** Cues more than one game plays, note for note. A game picks the ones it uses into its own `sfx`. */
  const cues = {
    /** Button / pick. */
    pop: () => tone('sine', 520, 880, 0.09, 0.5),
    /** A clock running out. */
    tick: () => tone('square', 990, 990, 0.04, 0.14),
    /** 3, 2, 1… */
    count: () => tone('triangle', 440, 440, 0.12, 0.35),
    /** …go. */
    go: () => tone('triangle', 660, 1320, 0.22, 0.4),
    /** No, not that. */
    nope: () => tone('square', 180, 120, 0.16, 0.2),
    /** You won. */
    tada: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, i === 3 ? 0.5 : 0.14, 0.4, i * 0.11)),
    /** Not your round: a soft sigh, not a buzzer. */
    lose: () => [392, 349, 294].forEach((f, i) => tone('sine', f, f * 0.96, i === 2 ? 0.6 : 0.24, 0.28, i * 0.22)),
  };

  /** A short buzz on phones that have one. */
  function buzz(ms: number): void {
    if (!isMuted()) navigator.vibrate?.(ms);
  }

  return { isMuted, setMuted, unlockAudio, tone, noise, heckle, cues, buzz };
}
