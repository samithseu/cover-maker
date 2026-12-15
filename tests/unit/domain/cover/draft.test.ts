import { describe, expect, it } from 'vite-plus/test';
import {
  FORM_DRAFT_KEY,
  FORM_DRAFT_MAX_RAW_LENGTH,
  FORM_DRAFT_VERSION,
  isDefaultCoverState,
  parseCoverDraft,
  serializeCoverDraft,
} from '../../../../src/domain/cover/draft';
import { emptyFormState } from '../../../../src/domain/cover/defaults';
import { LIMITS } from '../../../../src/domain/cover/limits';
import type { CoverFormState, CustomFrameAsset } from '../../../../src/domain/cover/types';

function filledState(overrides: Partial<CoverFormState> = {}): CoverFormState {
  return {
    school: 'វិទ្យាល័យ',
    grade: '11J',
    subjectsText: 'គណិតវិទ្យា, រូបវិទ្យា',
    name: 'សុខ សុវណ្ណ',
    year: '2025',
    frameId: 'frame-3',
    customFrame: null,
    paperSize: 'a4',
    fontSizePt: 24,
    textGapPt: 6,
    textColor: '#1122aa',
    ...overrides,
  };
}

const customFrame: CustomFrameAsset = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  name: 'secret-frame.png',
  mime: 'image/png',
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]),
  width: 128,
  height: 128,
  sizeBytes: 8,
};

describe('pure draft codec', () => {
  it('serializes and parses a versioned draft round-trip', () => {
    const state = filledState({ textColor: '#AABBCC' });
    const raw = serializeCoverDraft(state);
    const persisted = JSON.parse(raw) as Record<string, unknown>;
    expect(FORM_DRAFT_KEY).toBe('cover-maker:form-draft:v1');
    expect(FORM_DRAFT_VERSION).toBe(1);
    expect(persisted.version).toBe(FORM_DRAFT_VERSION);
    expect(Object.keys(persisted)).toEqual([
      'version',
      'school',
      'grade',
      'subjectsText',
      'name',
      'year',
      'frameId',
      'paperSize',
      'fontSizePt',
      'textGapPt',
      'textColor',
    ]);
    expect(persisted.frameId).toBe('frame-3');
    expect(persisted.textColor).toBe('#aabbcc');
    expect(persisted).not.toHaveProperty('customFrame');
    expect(parseCoverDraft(raw)).toEqual({ ...state, textColor: '#aabbcc', customFrame: null });
  });

  it('rejects malformed, non-object, empty, and wrong-version payloads', () => {
    expect(parseCoverDraft(null)).toBeNull();
    expect(parseCoverDraft(undefined)).toBeNull();
    expect(parseCoverDraft('')).toBeNull();
    expect(parseCoverDraft('{bad json')).toBeNull();
    expect(parseCoverDraft('null')).toBeNull();
    expect(parseCoverDraft('[]')).toBeNull();
    expect(parseCoverDraft('"text"')).toBeNull();
    expect(parseCoverDraft(JSON.stringify({ version: 2, school: 'School' }))).toBeNull();
    expect(parseCoverDraft(JSON.stringify({ school: 'School' }))).toBeNull();
  });

  it('validates each field and falls back to defaults for invalid values', () => {
    const raw = JSON.stringify({
      version: 1,
      school: 42,
      grade: 'G'.repeat(LIMITS.fieldMax + 1),
      subjectsText: 'S'.repeat(LIMITS.subjectsTextMax + 1),
      name: 'Ok',
      year: false,
      frameId: 'custom',
      paperSize: 'bogus',
      fontSizePt: 99,
      textGapPt: '5',
      textColor: 'red',
      extra: 'ignored',
    });
    const state = parseCoverDraft(raw);
    expect(state).toEqual({
      ...emptyFormState(),
      name: 'Ok',
      customFrame: null,
    });
  });

  it('ignores a raw JSON __proto__ payload without prototype pollution', () => {
    const raw = '{"version":1,"school":"Safe","__proto__":{"polluted":true},"textColor":"#123456"}';
    const state = parseCoverDraft(raw);
    expect(state?.school).toBe('Safe');
    expect(state?.textColor).toBe('#123456');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call({}, 'polluted')).toBe(false);
  });

  it('accepts boundary values and normalizes unknown frames to frame-1', () => {
    const raw = JSON.stringify({
      version: 1,
      school: 'A'.repeat(LIMITS.fieldMax),
      grade: '',
      subjectsText: 'B'.repeat(LIMITS.subjectsTextMax),
      name: 'Name',
      year: '2026',
      frameId: 'frame-10',
      paperSize: 'letter',
      fontSizePt: 32,
      textGapPt: 12,
      textColor: '#ABCDEF',
    });
    const state = parseCoverDraft(raw);
    expect(state?.school).toHaveLength(LIMITS.fieldMax);
    expect(state?.subjectsText).toHaveLength(LIMITS.subjectsTextMax);
    expect(state?.frameId).toBe('frame-10');
    expect(state?.paperSize).toBe('letter');
    expect(state?.fontSizePt).toBe(32);
    expect(state?.textGapPt).toBe(12);
    expect(state?.textColor).toBe('#abcdef');
    expect(state?.customFrame).toBeNull();

    const unknownFrame = parseCoverDraft(JSON.stringify({ version: 1, frameId: 'frame-99' }));
    expect(unknownFrame?.frameId).toBe('frame-1');
  });

  it('never persists custom frame bytes, filenames, or the custom frame choice', () => {
    const raw = serializeCoverDraft({
      ...filledState(),
      frameId: 'custom',
      customFrame,
    });
    expect(raw).not.toContain('secret-frame.png');
    expect(raw).not.toContain('"custom"');
    expect(raw).not.toContain('customFrame');
    expect(raw).not.toContain(customFrame.id);
    const parsed = parseCoverDraft(raw);
    expect(parsed?.frameId).toBe('frame-1');
    expect(parsed?.customFrame).toBeNull();

    const savedCustomChoice = parseCoverDraft(
      JSON.stringify({
        version: 1,
        ...filledState(),
        frameId: 'custom',
        frame: 'custom',
        customFrame: { name: 'leak.png', bytes: [1, 2, 3] },
      }),
    );
    expect(savedCustomChoice?.frameId).toBe('frame-1');
    expect(savedCustomChoice?.customFrame).toBeNull();
  });

  it('bounds oversized values and raw draft JSON before parsing', () => {
    const raw = serializeCoverDraft(
      filledState({
        school: 'X'.repeat(LIMITS.fieldMax + 500),
        subjectsText: 'Y'.repeat(LIMITS.subjectsTextMax + 500),
      }),
    );
    expect(raw.length).toBeLessThan(1000);
    const parsed = parseCoverDraft(raw);
    expect(parsed?.school).toBe('');
    expect(parsed?.subjectsText).toBe('');

    expect(parseCoverDraft('{')).toBeNull();
    expect(parseCoverDraft('x'.repeat(FORM_DRAFT_MAX_RAW_LENGTH + 1))).toBeNull();
    expect(
      parseCoverDraft(`{"version":1,"school":"${'x'.repeat(FORM_DRAFT_MAX_RAW_LENGTH)}"}`),
    ).toBeNull();

    const escapedMax = serializeCoverDraft(
      filledState({
        school: '\u0000'.repeat(LIMITS.fieldMax),
        grade: '\u0000'.repeat(LIMITS.fieldMax),
        subjectsText: '\u0000'.repeat(LIMITS.subjectsTextMax),
        name: '\u0000'.repeat(LIMITS.fieldMax),
        year: '\u0000'.repeat(LIMITS.fieldMax),
      }),
    );
    expect(escapedMax.length).toBeLessThan(FORM_DRAFT_MAX_RAW_LENGTH);
    const restored = parseCoverDraft(escapedMax);
    expect(restored?.subjectsText).toHaveLength(LIMITS.subjectsTextMax);
  });

  it('ignores custom-frame-only differences when detecting default state', () => {
    expect(isDefaultCoverState(emptyFormState())).toBe(true);
    expect(isDefaultCoverState(filledState())).toBe(false);
    expect(isDefaultCoverState({ ...emptyFormState(), customFrame })).toBe(true);
    expect(
      isDefaultCoverState({
        ...emptyFormState(),
        frameId: 'custom',
        customFrame,
      }),
    ).toBe(true);
    expect(isDefaultCoverState({ ...emptyFormState(), school: 'Changed', customFrame })).toBe(
      false,
    );
  });
});
