/** Every built-in picture, in the order the home screen shows them: small ones first. */
import { parseArt, type Puzzle } from './puzzle.js';
import { butterfly, cat, flower, ghost, mushroom, rocket, tree } from './pictures/mirrored.js';
import { quilt, rainbow, sunset } from './pictures/ruled.js';
import { apple, duck, fish, heart } from './pictures/small.js';

export const CATALOGUE: Puzzle[] = [heart, duck, mushroom, flower, apple, ghost, cat, fish, tree, rocket, butterfly, rainbow, quilt, sunset].map(parseArt);
