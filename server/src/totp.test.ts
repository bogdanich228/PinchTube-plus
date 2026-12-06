import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, currentStep, generateRecoveryCodes, hashRecoveryCode } from './totp.js';

describe('TOTP helpers', () => {
  it('encodes and decodes base32 values', () => {
    expect(base32Encode(Buffer.from('foo'))).toBe('MZXW6');
    expect(base32Decode('mzx w6')).toEqual(Buffer.from('foo'));
  });

  it('calculates 30-second time steps', () => {
    expect(currentStep(0)).toBe(0);
    expect(currentStep(30_000)).toBe(1);
    expect(currentStep(89_999)).toBe(2);
  });

  it('generates unique recovery codes and normalises them before hashing', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes.every((code) => /^[0-9a-f]{4}(?:-[0-9a-f]{4}){2}$/.test(code))).toBe(true);
    expect(hashRecoveryCode('a1b2-c3d4-e5f6')).toBe(hashRecoveryCode('A1B2 C3D4 E5F6'));
  });
});
