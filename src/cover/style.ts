export const DEFAULT_FONT_SIZE_PT = 20;
export const DEFAULT_TEXT_GAP_PT = 0;
export const DEFAULT_TEXT_COLOR = '#000000';

export const TEXT_STYLE_LIMITS = Object.freeze({
  fontSizeMinPt: 12,
  fontSizeMaxPt: 32,
  fontSizeStepPt: 1,
  textGapMinPt: 0,
  textGapMaxPt: 12,
  textGapStepPt: 1,
});

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string' || !HEX_COLOR_PATTERN.test(value)) {
    return null;
  }
  return value.toLowerCase();
}

export type RgbColor = [number, number, number];

export function hexToRgb(value: string): RgbColor | null {
  const normalized = normalizeHexColor(value);
  if (!normalized) {
    return null;
  }
  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16),
  ];
}
