/** The little pictures on the buttons, as plain lines. A look may draw its own instead. */
import type { SceneId } from '../../../shared/src/scenes';

export type ArtName = SceneId | 'unwrap' | 'wrap' | 'lock' | 'unlock' | 'charms' | 'sound' | 'mute' | 'look' | 'close';

/** On a 24 by 24 field, drawn with a round pen. */
const LINES: Record<ArtName, string> = {
  slime: 'M4 15c0-5 3-9 8-9s8 4 8 9c0 3-2 4-4 4-1.500 0-2-1-4-1s-2.500 1-4 1c-2 0-4-1-4-4zM8.500 11.500c.500-1.500 1.500-2.500 3-2.800',
  rain: 'M12 3.500c3 4 5.500 6.800 5.500 10a5.500 5.500 0 0 1-11 0c0-3.200 2.500-6 5.500-10zM9.300 14a2.800 2.800 0 0 0 2.400 2.700',
  bubbles: 'M9.500 4.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM17.500 13.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6.800 9.200a2.800 2.800 0 0 1 2-1.900',
  paper: 'M5 4.500h10l4 4v11H5zM15 4.500v4h4M8 13l3-1.500 2 2 3-1.500M8 16.500l2.500-1 2.500 1.200',
  keys: 'M4.500 5h15v14h-15zM9.500 12v7M14.500 12v7M8 5v7h3V5M13 5v7h3V5',
  sand: 'M3.500 9c3-2.500 5.500-2.500 8.500 0s5.500 2.500 8.500 0M3.500 13.500c3-2.500 5.500-2.500 8.500 0s5.500 2.500 8.500 0M3.500 18c3-2.500 5.500-2.500 8.500 0s5.500 2.500 8.500 0',
  unwrap: 'M5 11v8.500h14V11M3.500 7.500 19 4.200l.800 3.300L4.300 10.800zM12 14v2.500',
  wrap: 'M5 11v8.500h14V11M4 7.500h16V11H4zM12 7.500v12M12 7.500C10 3 6 4 7.500 7.500M12 7.500c2-4.500 6-3.500 4.500 0',
  lock: 'M6 11h12v8.500H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.500v1.800',
  unlock: 'M6 11h12v8.500H6zM8.500 11V8a3.500 3.500 0 0 1 6.800-1.200M12 14.500v1.800',
  charms: 'M12 4l2.300 4.900 5.200.700-3.800 3.700 1 5.300L12 16l-4.700 2.600 1-5.300-3.800-3.700 5.200-.700z',
  sound: 'M4.500 9.500v5h3l4.500 4v-13l-4.500 4zM15.500 9.500a3.500 3.500 0 0 1 0 5M18 7a7 7 0 0 1 0 10',
  mute: 'M4.500 9.500v5h3l4.500 4v-13l-4.500 4zM15.500 9.700l4.500 4.600M20 9.700l-4.500 4.600',
  look: 'M12 4a8 8 0 1 0 0 16c1.500 0 2-1 1.500-2.200-.600-1.500.200-2.800 1.800-2.800H17a3 3 0 0 0 3-3c0-4.500-3.600-8-8-8zM8 11.500v.010M11 8v.010M15 8.800v.010',
  close: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
};

export function lineArt(name: ArtName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', LINES[name]);
  svg.append(path);
  return svg;
}

/** The same lines for a canvas, on the 24 by 24 field. */
export const artPath = (name: ArtName): Path2D => new Path2D(LINES[name]);
