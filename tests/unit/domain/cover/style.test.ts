import { describe, expect, it } from 'vite-plus/test';
import { hexToRgb, normalizeHexColor } from '../../../../src/domain/cover/style';

describe('pure cover color helpers', () => {
  it('normalizes canonical hex colors and rejects malformed values', () => {
    expect(normalizeHexColor('#AbCdEf')).toBe('#abcdef');
    expect(normalizeHexColor('#000000')).toBe('#000000');
    for (const bad of [
      'red',
      '#fff',
      'ffffff',
      '#gggggg',
      '#1234567',
      ' #123456',
      '#12345z',
      null,
      undefined,
      123,
    ]) {
      expect(normalizeHexColor(bad)).toBeNull();
    }
  });

  it('converts hex colors to bounded integer RGB tuples', () => {
    expect(hexToRgb('#000000')).toEqual([0, 0, 0]);
    expect(hexToRgb('#ffffff')).toEqual([255, 255, 255]);
    expect(hexToRgb('#1a2B3c')).toEqual([26, 43, 60]);
    expect(hexToRgb('#ff0080')).toEqual([255, 0, 128]);
    expect(hexToRgb('not-a-color')).toBeNull();
    for (const channel of hexToRgb('#abcdef') ?? []) {
      expect(Number.isInteger(channel)).toBe(true);
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(255);
    }
  });
});
