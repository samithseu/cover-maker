export const LIMITS = Object.freeze({
  fieldMax: 100,
  subjectMax: 80,
  maxSubjects: 20,
  subjectsTextMax: 2000,
  debounceMs: 100,
});

export const TEXT_STYLE_LIMITS = Object.freeze({
  fontSizeMinPt: 12,
  fontSizeMaxPt: 32,
  fontSizeStepPt: 1,
  textGapMinPt: 0,
  textGapMaxPt: 12,
  textGapStepPt: 1,
});

export const FRAME_MAX_BYTES = 2 * 1024 * 1024;

export const CUSTOM_FRAME_LIMITS = Object.freeze({
  maxBytes: FRAME_MAX_BYTES,
  minDimension: 64,
  maxDimension: 4096,
  maxPixels: 16_777_216,
  nameMax: 80,
  mimes: Object.freeze(['image/png', 'image/jpeg'] as const),
});
