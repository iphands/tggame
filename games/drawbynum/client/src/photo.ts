/** A photo from the player's device, read in the page and never sent anywhere. */

/** The longest side kept of a photo: plenty to sample a small grid from, and light on memory. */
const MAX_PHOTO = 1536;

/**
 * The photo on a canvas, the right way up (the browser applies the camera's orientation when it
 * draws an image) and no bigger than it needs to be. Rejects when the file is not a picture.
 */
export function loadPhoto(file: File): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, MAX_PHOTO / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not a picture'));
    };
    img.src = url;
  });
}

/**
 * The square of the photo starting at (`sx`, `sy`), `size` across, shrunk to `n` by `n` pixels.
 * Shrunk in two steps, because one big step skips most of the photo's pixels and leaves speckle.
 */
export function sample(photo: HTMLCanvasElement, sx: number, sy: number, size: number, n: number): ImageData {
  const mid = document.createElement('canvas');
  mid.width = mid.height = Math.min(n * 4, Math.max(n, Math.round(size)));
  const mctx = mid.getContext('2d')!;
  mctx.imageSmoothingQuality = 'high';
  mctx.drawImage(photo, sx, sy, size, size, 0, 0, mid.width, mid.height);
  const out = document.createElement('canvas');
  out.width = out.height = n;
  const octx = out.getContext('2d', { willReadFrequently: true })!;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(mid, 0, 0, n, n);
  return octx.getImageData(0, 0, n, n);
}
