import {hashPin, isValidPinFormat, MAX_PIN_LENGTH, MIN_PIN_LENGTH, verifyPin} from '../src/utils/applock';

describe('isValidPinFormat', () => {
  it('accepts 4-8 digit numeric PINs', () => {
    expect(isValidPinFormat('1234')).toBe(true);
    expect(isValidPinFormat('12345678')).toBe(true);
  });
  it('rejects too short, too long, or non-numeric input', () => {
    expect(isValidPinFormat('1'.repeat(MIN_PIN_LENGTH - 1))).toBe(false);
    expect(isValidPinFormat('1'.repeat(MAX_PIN_LENGTH + 1))).toBe(false);
    expect(isValidPinFormat('12a4')).toBe(false);
    expect(isValidPinFormat('')).toBe(false);
  });
});

describe('hashPin / verifyPin', () => {
  it('is deterministic and verifies the same PIN', () => {
    const hash = hashPin('1234');
    expect(hash).toBe(hashPin('1234'));
    expect(verifyPin('1234', hash)).toBe(true);
  });
  it('rejects a different PIN', () => {
    const hash = hashPin('1234');
    expect(verifyPin('4321', hash)).toBe(false);
  });
  it('never stores the PIN in plain text', () => {
    expect(hashPin('1234')).not.toBe('1234');
  });
});
