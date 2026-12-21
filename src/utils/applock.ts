// Pure PIN-lock logic (no React Native / storage imports) so it is unit-testable in isolation.
import {sha256} from 'js-sha256';

export const MIN_PIN_LENGTH = 4;
export const MAX_PIN_LENGTH = 8;

export function isValidPinFormat(pin: string): boolean {
  return /^\d+$/.test(pin) && pin.length >= MIN_PIN_LENGTH && pin.length <= MAX_PIN_LENGTH;
}

export function hashPin(pin: string): string {
  return sha256(pin);
}

export function verifyPin(pin: string, hash: string): boolean {
  return hashPin(pin) === hash;
}
