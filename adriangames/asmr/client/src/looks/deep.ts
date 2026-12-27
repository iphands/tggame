import { Surface } from '../render';
import { lineArt } from './art';
export const deepKit = { make: (canvas: HTMLCanvasElement) => new Surface(canvas), art: lineArt };
