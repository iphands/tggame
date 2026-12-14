import { describe, expect, it } from 'vitest';
import { fromB64, toB64 } from '../shared/src/b64';

describe('toB64 / fromB64', () => {
  it('keeps every byte over a round trip, and a long one in pieces', () => {
    const bytes = new Uint8Array(20_000); // longer than one piece: the chunking has to hold
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7 + (i >> 3)) & 0xff;
    const back = fromB64(toB64(bytes));
    expect(back).not.toBeNull();
    expect(back!.length).toBe(bytes.length);
    expect(back).toEqual(bytes);
  });

  it('keeps nothing as nothing', () => {
    expect(fromB64(toB64(new Uint8Array(0)))).toEqual(new Uint8Array(0));
  });

  it('gives null for rubbish', () => {
    expect(fromB64('not base64!!')).toBeNull();
  });
});
