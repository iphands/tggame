/** Browser-only saves, under `hh-…` so that no other game on the same page can collide. */
import { getItem, savedBits, setItem } from '@tggame/base/client/storage';
import { customerById, type Customer } from '../../shared/src/customers';
import { isHex } from '../../shared/src/colour';
import { Hair, rgbOf } from '../../shared/src/hair';
import { isAccessoryId, isFaceId, type AccessoryId, type FaceId } from '../../shared/src/looks';
import { decodeHair, encodeHair } from '../../shared/src/save';

export const bits = savedBits('hh');

const key = (customer: Customer): string => `hh-hair-${customer.id}`;

export const freshHair = (customer: Customer): Hair =>
  new Hair(customer.skull, customer.seed, customer.style, rgbOf(customer.hairColour));

export function loadHair(customer: Customer): Hair {
  const hair = freshHair(customer);
  decodeHair(getItem(key(customer)), hair);
  return hair;
}

export const saveHair = (customer: Customer, hair: Hair): void => setItem(key(customer), encodeHair(hair));

export const loadCustomer = (): Customer => customerById(getItem('hh-current'));
export const saveCustomer = (customer: Customer): void => setItem('hh-current', customer.id);

export function loadAccessory(customer: Customer): AccessoryId {
  const saved = getItem(`hh-acc-${customer.id}`);
  return isAccessoryId(saved) ? saved : 'none';
}
export const saveAccessory = (customer: Customer, id: AccessoryId): void => setItem(`hh-acc-${customer.id}`, id);

export function loadFace(customer: Customer): FaceId {
  const saved = getItem(`hh-face-${customer.id}`);
  return isFaceId(saved) ? saved : 'neutral';
}
export const saveFace = (customer: Customer, id: FaceId): void => setItem(`hh-face-${customer.id}`, id);

export function loadMix(): string {
  const saved = getItem('hh-mix');
  return isHex(saved) ? saved : '#7ad0d8';
}
export const saveMix = (hex: string): void => setItem('hh-mix', hex);
