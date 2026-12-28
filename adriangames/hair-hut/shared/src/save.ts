/**
 * A haircut as text, small enough for the browser's storage: every number becomes one byte, or
 * two where a cut would otherwise move. Only what differs between visits is kept; where hair
 * grows comes from the customer.
 */
import { clamp } from '@tggame/base/shared/num';
import { MAX_LEN, MIN_LEN, POINTS, SEG } from './groom.js';
import { STRANDS, type Hair } from './hair.js';

/** Bump it when the numbers below change meaning: older saves are then a fresh visit. */
const VERSION = 'hh2.';
/** Curl changes slowly along a strand, so every second point is enough. Colour and wetness have sharp edges. */
const HALF = Math.ceil(POINTS / 2);
const PER = (POINTS - 1) * 2 + 2 + POINTS * 4 + HALF + 4;

const byte = (v: number): number => clamp(Math.round(v * 255), 0, 255);
const signed = (v: number): number => clamp(Math.round(v * 120) + 128, 0, 255);

function toText(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

export function encodeHair(hair: Hair): string {
  const out = new Uint8Array(STRANDS * PER);
  let o = 0;
  for (let i = 0; i < STRANDS; i++) {
    const at = i * POINTS;
    for (let j = 1; j < POINTS; j++) {
      const k = (at + j) * 2;
      out[o++] = signed((hair.rest[k] - hair.rest[k - 2]) / SEG);
      out[o++] = signed((hair.rest[k + 1] - hair.rest[k - 1]) / SEG);
    }
    const len = Math.round((hair.len[i] / MAX_LEN) * 65535);
    out[o++] = len >> 8;
    out[o++] = len & 255;
    for (let c = at * 3; c < (at + POINTS) * 3; c++) out[o++] = hair.col[c];
    for (let k = at; k < at + POINTS; k++) out[o++] = byte(hair.wet[k]);
    for (let k = at; k < at + POINTS; k += 2) out[o++] = byte(hair.curl[k] / 32);
    out[o++] = byte(hair.freq[i] / 0.2);
    out[o++] = byte(hair.frizz[i]);
    out[o++] = byte(hair.shine[i]);
    out[o++] = byte(hair.blunt[i]);
  }
  return VERSION + toText(out);
}

/** Put a saved haircut on `hair`. False, with `hair` untouched, if the text is not one. */
export function decodeHair(text: string | null, hair: Hair): boolean {
  if (!text?.startsWith(VERSION)) return false;
  let raw: string;
  try {
    raw = atob(text.slice(VERSION.length));
  } catch {
    return false;
  }
  if (raw.length !== STRANDS * PER) return false;
  let o = 0;
  const next = (): number => raw.charCodeAt(o++);
  for (let i = 0; i < STRANDS; i++) {
    const at = i * POINTS;
    // The root never moves, so it is already where it should be.
    for (let j = 1; j < POINTS; j++) {
      const k = (at + j) * 2;
      hair.rest[k] = hair.rest[k - 2] + ((next() - 128) / 120) * SEG;
      hair.rest[k + 1] = hair.rest[k - 1] + ((next() - 128) / 120) * SEG;
    }
    hair.len[i] = clamp(((next() * 256 + next()) / 65535) * MAX_LEN, MIN_LEN, MAX_LEN);
    for (let c = at * 3; c < (at + POINTS) * 3; c++) hair.col[c] = next();
    for (let k = at; k < at + POINTS; k++) hair.wet[k] = next() / 255;
    for (let k = at; k < at + POINTS; k += 2) hair.curl[k] = (next() / 255) * 32;
    // The points between lie halfway, and one past the last kept is like it.
    for (let j = 1; j < POINTS; j += 2) {
      const a = at + j - 1, b = j + 1 < POINTS ? a + 2 : a;
      hair.curl[at + j] = (hair.curl[a] + hair.curl[b]) / 2;
    }
    hair.foam.fill(0, at, at + POINTS);
    hair.freq[i] = (next() / 255) * 0.2;
    hair.frizz[i] = next() / 255;
    hair.shine[i] = next() / 255;
    hair.blunt[i] = next() / 255;
  }
  hair.settle();
  return true;
}
