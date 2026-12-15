import { describe, expect, it } from 'vite-plus/test';
import {
  DEFAULT_DRAFT_DEBOUNCE_MS,
  DEFAULT_FRAME_ID,
  DEFAULT_FONT_SIZE_PT,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT_GAP_PT,
  FORM_DRAFT_KEY,
  FORM_DRAFT_VERSION,
  emptyFormState,
} from '../../../../src/domain/cover/defaults';
import {
  CUSTOM_FRAME_LIMITS,
  FRAME_MAX_BYTES,
  LIMITS,
  TEXT_STYLE_LIMITS,
} from '../../../../src/domain/cover/limits';

describe('cover defaults and limits', () => {
  it('exposes the exact default values and a fresh empty form state', () => {
    expect(DEFAULT_FRAME_ID).toBe('frame-1');
    expect(DEFAULT_FONT_SIZE_PT).toBe(20);
    expect(DEFAULT_TEXT_GAP_PT).toBe(0);
    expect(DEFAULT_TEXT_COLOR).toBe('#000000');
    expect(FORM_DRAFT_KEY).toBe('cover-maker:form-draft:v1');
    expect(FORM_DRAFT_VERSION).toBe(1);
    expect(DEFAULT_DRAFT_DEBOUNCE_MS).toBe(200);

    const first = emptyFormState();
    expect(first).toEqual({
      school: '',
      grade: '',
      subjectsText: '',
      name: '',
      year: '',
      frameId: 'frame-1',
      customFrame: null,
      paperSize: 'a5',
      fontSizePt: 20,
      textGapPt: 0,
      textColor: '#000000',
    });
    first.school = 'changed';
    expect(emptyFormState().school).toBe('');
  });

  it('keeps all limits frozen with preserved values', () => {
    expect(LIMITS).toEqual({
      fieldMax: 100,
      subjectMax: 80,
      maxSubjects: 20,
      subjectsTextMax: 2000,
      debounceMs: 100,
    });
    expect(TEXT_STYLE_LIMITS).toEqual({
      fontSizeMinPt: 12,
      fontSizeMaxPt: 32,
      fontSizeStepPt: 1,
      textGapMinPt: 0,
      textGapMaxPt: 12,
      textGapStepPt: 1,
    });
    expect(FRAME_MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(CUSTOM_FRAME_LIMITS).toEqual({
      maxBytes: FRAME_MAX_BYTES,
      minDimension: 64,
      maxDimension: 4096,
      maxPixels: 16_777_216,
      nameMax: 80,
      mimes: ['image/png', 'image/jpeg'],
    });
    expect(Object.isFrozen(LIMITS)).toBe(true);
    expect(Object.isFrozen(TEXT_STYLE_LIMITS)).toBe(true);
    expect(Object.isFrozen(CUSTOM_FRAME_LIMITS)).toBe(true);
    expect(Object.isFrozen(CUSTOM_FRAME_LIMITS.mimes)).toBe(true);
  });
});
