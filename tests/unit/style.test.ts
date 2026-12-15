import { describe, expect, it } from 'vite-plus/test';
import {
  DEFAULT_FONT_SIZE_PT,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT_GAP_PT,
  TEXT_STYLE_LIMITS,
  hexToRgb,
  normalizeHexColor,
} from '../../src/cover/style';

describe('cover text style helpers', () => {
  it('exposes baseline defaults and integer step limits', () => {
    expect(DEFAULT_FONT_SIZE_PT).toBe(20);
    expect(DEFAULT_TEXT_GAP_PT).toBe(0);
    expect(DEFAULT_TEXT_COLOR).toBe('#000000');
    expect(TEXT_STYLE_LIMITS).toMatchObject({
      fontSizeMinPt: 12,
      fontSizeMaxPt: 32,
      fontSizeStepPt: 1,
      textGapMinPt: 0,
      textGapMaxPt: 12,
      textGapStepPt: 1,
    });
  });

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
