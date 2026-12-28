/** The three people from the approved pictures, and where the hair goes on each of them. */
import type { Skull, StyleId } from './groom.js';

export interface Customer {
  readonly id: string;
  readonly name: string;
  readonly skull: Skull;
  readonly hairColour: string;
  readonly style: StyleId;
  /** Makes each head of hair its own. Changing it unsettles every saved haircut. */
  readonly seed: number;
}

export const CUSTOMERS: readonly Customer[] = [
  { id: 'mia', name: 'Mia', skull: { cx: 512, cy: 385, rx: 176, ry: 203 }, hairColour: '#5b3622', style: 'long', seed: 11 },
  { id: 'lulu', name: 'Lulu', skull: { cx: 512, cy: 386, rx: 174, ry: 206 }, hairColour: '#2c2024', style: 'cloud', seed: 29 },
  { id: 'sol', name: 'Sol', skull: { cx: 512, cy: 376, rx: 180, ry: 206 }, hairColour: '#b4501f', style: 'quiff', seed: 47 },
];

export const customerById = (id: string | null): Customer =>
  CUSTOMERS.find((customer) => customer.id === id) ?? CUSTOMERS[0];
