import { describe, expect, it } from 'vitest';
import { isShort } from './video.mapper.js';

describe('Shorts classification', () => {
  it('gives manual modes priority over automatic orientation', () => {
    expect(isShort({ short_mode: 'short', width: 1920, height: 1080 })).toBe(true);
    expect(isShort({ short_mode: 'regular', width: 1080, height: 1920 })).toBe(false);
  });
});
