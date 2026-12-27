import { Surface } from '../render';
import { lineArt } from './art';
export const pocketKit = { make: (canvas: HTMLCanvasElement) => new Surface(canvas), art: lineArt };
