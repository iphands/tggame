/** The colour wheel: a hue and strength to touch, and a slider from dark to light. */
import { h } from '@tggame/base/client/dom';
import { clamp } from '@tggame/base/shared/num';
import { hslToHex } from '../../shared/src/colour';
import { rgbOf } from '../../shared/src/hair';

const SIZE = 360;

export function colourWheel(start: string, changed: (hex: string) => void): HTMLElement {
  const [r, g, b] = rgbOf(start).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let light = (max + min) / 2;
  let strength = d ? d / (1 - Math.abs(2 * light - 1)) : 0;
  let hue = !d ? 0 : max === r ? (g - b) / d / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;

  const canvas = h('canvas', { width: SIZE, height: SIZE, role: 'img', 'aria-label': 'Colour wheel: touch a colour' });
  const dot = h('i', { class: 'wheel-dot' });
  const slider = h('input', { type: 'range', min: '12', max: '92', class: 'wheel-light', 'aria-label': 'Darker or lighter' });
  const ctx = canvas.getContext('2d')!;

  const paint = (): void => {
    const image = ctx.createImageData(SIZE, SIZE);
    const c = SIZE / 2;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = (x + 0.5 - c) / c, dy = (y + 0.5 - c) / c;
        const far = Math.hypot(dx, dy);
        if (far > 1) continue;
        const k = (y * SIZE + x) * 4;
        const s = Math.min(1, far), t = (((Math.atan2(dy, dx) / (Math.PI * 2)) % 1) + 1) % 1;
        const a = s * Math.min(light, 1 - light);
        for (let ch = 0; ch < 3; ch++) {
          const q = ([0, 8, 4][ch] + t * 12) % 12;
          image.data[k + ch] = 255 * (light - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)));
        }
        image.data[k + 3] = 255 * clamp((1 - far) * c, 0, 1);
      }
    }
    ctx.putImageData(image, 0, 0);
  };
  const show = (): void => {
    const hex = hslToHex(hue, strength, light);
    const a = hue * Math.PI * 2;
    dot.style.left = `${50 + Math.cos(a) * strength * 50}%`;
    dot.style.top = `${50 + Math.sin(a) * strength * 50}%`;
    dot.style.background = hex;
    slider.style.setProperty('--from', hslToHex(hue, strength, 0.12));
    slider.style.setProperty('--mid', hslToHex(hue, strength, 0.5));
    slider.style.setProperty('--to', hslToHex(hue, strength, 0.92));
  };
  const pick = (e: PointerEvent): void => {
    const box = canvas.getBoundingClientRect();
    const dx = ((e.clientX - box.left) / box.width) * 2 - 1, dy = ((e.clientY - box.top) / box.height) * 2 - 1;
    strength = Math.min(1, Math.hypot(dx, dy));
    hue = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
    show();
    changed(hslToHex(hue, strength, light));
  };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pick(e); });
  canvas.addEventListener('pointermove', (e) => { if (canvas.hasPointerCapture(e.pointerId)) pick(e); });
  slider.value = String(Math.round(light * 100));
  slider.addEventListener('input', () => {
    light = Number(slider.value) / 100;
    paint();
    show();
    changed(hslToHex(hue, strength, light));
  });
  light = clamp(light, 0.12, 0.92);
  paint();
  show();
  return h('div', { class: 'wheel' }, h('div', { class: 'wheel-disc' }, canvas, dot), slider);
}
