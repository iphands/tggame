import { Surface } from '../render';
import { lineArt } from './art';
export const stitchedKit = { make: (canvas: HTMLCanvasElement) => new Surface(canvas), art: lineArt };
