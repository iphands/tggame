import { Surface } from '../render';
import { lineArt } from './art';
export const macroKit = { make: (canvas: HTMLCanvasElement) => new Surface(canvas), art: lineArt };
