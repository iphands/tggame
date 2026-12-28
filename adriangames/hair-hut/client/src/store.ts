/** Browser-only saves, namespaced so Hair Hut cannot collide with another game. */
import { getItem, setItem } from '@tggame/base/client/storage';
import {
  CUSTOMERS,
  decodeHair,
  encodeHair,
  initialHair,
  type Customer,
  type HairState,
} from '../../shared/src/salon';

const hairKey = (customer: Customer): string => `hh-hair-${customer.id}`;

export function loadHair(customer: Customer): HairState {
  return decodeHair(getItem(hairKey(customer)), customer);
}

/** False when private browsing or storage limits prevented the save. */
export function saveHair(customer: Customer, hair: HairState): boolean {
  const text = encodeHair(hair);
  setItem(hairKey(customer), text);
  return getItem(hairKey(customer)) === text;
}

export function loadCurrentCustomer(): Customer {
  const id = getItem('hh-current');
  return CUSTOMERS.find((customer) => customer.id === id) ?? CUSTOMERS[0];
}

export function saveCurrentCustomer(customer: Customer): void {
  setItem('hh-current', customer.id);
}

/** A fresh start is explicit; the button asks before calling this. */
export function freshHair(customer: Customer): HairState {
  return initialHair(customer);
}
