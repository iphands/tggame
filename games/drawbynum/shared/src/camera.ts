/** Where the picture sits on the screen. All of it is plain arithmetic, so it can be tested. */

export interface View {
  /** The picture point (in cells) at the top-left corner of the screen. */
  x: number;
  y: number;
  /** Screen pixels per cell. */
  k: number;
}

/** Room left around the picture when it is fitted, in screen pixels. */
export const FIT_PAD = 14;
/** The biggest a cell may be drawn, in screen pixels. */
export const MAX_CELL = 72;

/** The scale at which a `w` by `h` picture just fits a `vw` by `vh` screen. */
export function fitScale(w: number, h: number, vw: number, vh: number): number {
  return Math.max(0.5, Math.min((vw - FIT_PAD * 2) / w, (vh - FIT_PAD * 2) / h));
}

/** The whole picture, centred. */
export function fit(w: number, h: number, vw: number, vh: number): View {
  const k = fitScale(w, h, vw, vh);
  return { k, x: (w - vw / k) / 2, y: (h - vh / k) / 2 };
}

/** The picture point under a screen point. Not rounded: floor it for a cell. */
export const toCellX = (v: View, sx: number): number => v.x + sx / v.k;
export const toCellY = (v: View, sy: number): number => v.y + sy / v.k;

/** The cell index under a screen point, or -1 when it is off the picture. */
export function cellAt(v: View, w: number, h: number, sx: number, sy: number): number {
  const cx = Math.floor(toCellX(v, sx));
  const cy = Math.floor(toCellY(v, sy));
  return cx < 0 || cy < 0 || cx >= w || cy >= h ? -1 : cy * w + cx;
}

/** The view at scale `k` that keeps the picture point under (`sx`, `sy`) where it is. */
export function zoomAbout(v: View, sx: number, sy: number, k: number): View {
  return { k, x: toCellX(v, sx) - sx / k, y: toCellY(v, sy) - sy / k };
}

/** The view at scale `k` with picture point (`cx`, `cy`) in the middle of the screen. */
export function centredOn(cx: number, cy: number, k: number, vw: number, vh: number): View {
  return { k, x: cx - vw / k / 2, y: cy - vh / k / 2 };
}

/**
 * Keeps the picture findable: the scale stays between the fitted one and `MAX_CELL`, a picture
 * narrower than the screen is centred, and a wider one cannot be dragged past its own edge
 * (less the fitting margin).
 */
export function clampView(v: View, w: number, h: number, vw: number, vh: number): View {
  const kMin = fitScale(w, h, vw, vh);
  const k = Math.min(Math.max(v.k, kMin), Math.max(kMin, MAX_CELL));
  const axis = (pos: number, size: number, screen: number): number => {
    const shown = screen / k;
    const pad = FIT_PAD / k;
    if (size + pad * 2 <= shown) return (size - shown) / 2;
    return Math.min(Math.max(pos, -pad), size + pad - shown);
  };
  return { k, x: axis(v.x, w, vw), y: axis(v.y, h, vh) };
}
