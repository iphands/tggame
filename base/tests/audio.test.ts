import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A context that says what state it is in and counts what is asked of it. */
class FakeContext {
  static last: FakeContext;
  state = 'suspended';
  refuse = false;
  resumes = 0;
  started = 0;
  currentTime = 0;
  sampleRate = 100;
  destination = {};
  constructor() {
    FakeContext.last = this;
  }
  resume(): Promise<void> {
    this.resumes += 1;
    if (this.refuse) return Promise.reject(new Error('still on the phone'));
    this.state = 'running';
    return Promise.resolve();
  }
  private node() {
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
    const n = {
      gain: param(), frequency: param(), Q: param(), threshold: param(), ratio: param(),
      connect: (to: unknown) => to,
      start: () => void (this.started += 1),
      stop() {},
    };
    return n;
  }
  createGain = () => this.node();
  createOscillator = () => this.node();
  createBufferSource = () => this.node();
  createBiquadFilter = () => this.node();
  createDynamicsCompressor = () => this.node();
  createBuffer = (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) });
}

/** Both engines, behind the one thing the test does with them. */
const engines = {
  party: async () => {
    const { createAudio } = await import('../src/client/audio.js');
    const a = createAudio({ muted: () => false, setMuted: () => {} });
    return { unlock: a.unlockAudio, sound: () => (a.tone('sine', 440, 440, 0.1, 0.3), a.noise(0.1, 0.3, 900, 400)) };
  },
  platformer: async () => {
    const { play, unlockAudio } = await import('../src/platformer/audio.js');
    return { unlock: unlockAudio, sound: () => play('hit') };
  },
};

describe.each(Object.entries(engines))('the %s sound', (_name, make) => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', { AudioContext: FakeContext });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('wakes on the first touch and leaves a running context alone', async () => {
    const { unlock } = await make();
    unlock();
    expect(FakeContext.last.state).toBe('running');
    unlock();
    expect(FakeContext.last.resumes).toBe(1);
  });

  it('comes back on the next touch after a call has interrupted it', async () => {
    const { unlock, sound } = await make();
    unlock();
    const ctx = FakeContext.last;
    ctx.state = 'interrupted';
    ctx.refuse = true; // the call is still going on; an unhandled refusal would fail this run
    unlock();
    await Promise.resolve();
    expect(ctx.state).toBe('interrupted');
    ctx.refuse = false;
    unlock();
    expect(ctx.state).toBe('running');
    sound();
    expect(ctx.started).toBe(2);
  });

  it('saves nothing up while it is interrupted', async () => {
    const { unlock, sound } = await make();
    unlock();
    FakeContext.last.state = 'interrupted';
    sound();
    expect(FakeContext.last.started).toBe(0);
  });
});
