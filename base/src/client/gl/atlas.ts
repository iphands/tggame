/**
 * One texture holding many small pictures, so a whole frame of them is one draw call.
 *
 * A game draws each of its sprites once, in 2D, on a small canvas of its own, and adds it here
 * under a key; the atlas finds it a place, sends just that piece to the GPU, and says where it
 * went. Nothing is ever taken out: when the atlas is full, or what was baked is no longer right
 * (the camera moved to another sharpness, the context came back empty), `reset` it and bake again
 * as the sprites are next asked for.
 */
import type { Gl } from './context.js';
import { textureBlank, texturePut, type Picture } from './texture.js';

/** Where a sprite sits: in pixels of the atlas, and as the texture coordinates of its corners. */
export type Region = { x: number; y: number; w: number; h: number; u0: number; v0: number; u1: number; v1: number };

/**
 * Places for rectangles in a square, in rows: each goes at the end of the first row that is tall
 * enough and has room, or starts a new row. Simple, and good when most things are of a few sizes.
 * `pad` pixels are left clear between any two, so one never bleeds into the next when it is drawn
 * at other than its own size.
 */
export class ShelfPacker {
  private shelves: { y: number; h: number; x: number }[] = [];
  private top = 0;
  constructor(
    readonly size: number,
    readonly pad = 2,
  ) {
    this.top = pad;
  }

  /** A place for `w` by `h`, or null if there is no room left. */
  place(w: number, h: number): { x: number; y: number } | null {
    const { size, pad } = this;
    if (w + pad * 2 > size || h + pad * 2 > size) return null;
    for (const s of this.shelves) {
      // not on a shelf much taller than it: that row is for bigger things
      if (h <= s.h && h * 2 >= s.h && s.x + w + pad <= size) {
        const at = { x: s.x, y: s.y };
        s.x += w + pad;
        return at;
      }
    }
    if (this.top + h + pad > size) return null;
    const shelf = { y: this.top, h, x: pad + w + pad };
    this.shelves.push(shelf);
    this.top += h + pad;
    return { x: pad, y: shelf.y };
  }

  reset(): void {
    this.shelves = [];
    this.top = this.pad;
  }
}

export type Atlas = {
  /** The texture, for the batch. Made anew by `reset`. */
  texture: () => WebGLTexture;
  /** Where the sprite under `key` is, if it has been added since the last reset. */
  get: (key: string) => Region | undefined;
  /** Add `pic` under `key`. Null if it will not fit: `reset` and start again. */
  add: (key: string, pic: Picture & { width: number; height: number }) => Region | null;
  /** Forget everything, on a fresh texture. */
  reset: () => void;
  readonly size: number;
};

/** An atlas `size` pixels square on `gl`. */
export function createAtlas(gl: Gl, size: number): Atlas {
  const packer = new ShelfPacker(size);
  const regions = new Map<string, Region>();
  let tex = textureBlank(gl, size, size);
  return {
    size,
    texture: () => tex,
    get: (key) => regions.get(key),
    add(key, pic) {
      const w = pic.width;
      const h = pic.height;
      const at = packer.place(w, h);
      if (!at) return null;
      texturePut(gl, tex, at.x, at.y, pic);
      const r: Region = { x: at.x, y: at.y, w, h, u0: at.x / size, v0: at.y / size, u1: (at.x + w) / size, v1: (at.y + h) / size };
      regions.set(key, r);
      return r;
    },
    reset() {
      packer.reset();
      regions.clear();
      gl.deleteTexture(tex);
      tex = textureBlank(gl, size, size);
    },
  };
}
