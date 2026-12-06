import { describe, expect, it } from 'vitest';
import { formatBytes, formatCount, formatDuration, shortSide } from './format';

describe('formatting helpers', () => {
  it('formats valid durations and ignores unknown values', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3_665)).toBe('1:01:05');
    expect(formatDuration(null)).toBe('');
  });

  it('formats file sizes using binary units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1_536)).toBe('1.5 KB');
    expect(formatBytes(1024 ** 3)).toBe('1.0 GB');
  });

  it('formats counts and landscape or portrait quality values', () => {
    expect(formatCount(1, 'video')).toBe('1 video');
    expect(formatCount(2, 'video')).toBe('2 videos');
    expect(shortSide(1920, 1080)).toBe(1080);
    expect(shortSide(1080, 1920)).toBe(1080);
    expect(shortSide(null, 720)).toBe(720);
  });
});
