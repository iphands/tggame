/** Jean Ralphio and Obie's portraits, as an element for the screens around the game. */
import { PETS, type Kind } from '../../shared/src/constants';
import { FACE_BOX, face } from './art';

export function portrait(kind: Kind, mood: 'calm' | 'itchy' | 'happy' = 'calm', size = 96): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const k = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  c.width = c.height = Math.round(size * k);
  c.style.width = c.style.height = `${size}px`;
  c.className = 'portrait';
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', PETS[kind].name);
  const g = c.getContext('2d')!;
  const s = c.width / (FACE_BOX.x1 - FACE_BOX.x0);
  g.setTransform(s, 0, 0, s, -FACE_BOX.x0 * s, -FACE_BOX.y0 * s);
  face(g, kind, mood);
  return c;
}
