import { describe, expect, it, vi } from 'vite-plus/test';
import { LIMITS } from '../../../../src/domain/cover/limits';
import {
  parseSubjects,
  validateCoverForm,
  validateCoverInput,
} from '../../../../src/domain/cover/validation';
import type {
  CoverFormState,
  CoverInput,
  CustomFrameAsset,
} from '../../../../src/domain/cover/types';

const customAsset: CustomFrameAsset = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'frame.png',
  mime: 'image/png',
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]),
  width: 100,
  height: 100,
  sizeBytes: 10,
};

const validState: CoverFormState = {
  school: '  វិទ្យាល័យកំពង់ស្ពឺ  ',
  grade: ' 11J ',
  subjectsText: ' ភាសាខ្មែរ , , គណិតវិទ្យា , ',
  name: ' សុខ សុវណ្ណ ',
  year: ' ២០២៥ - ២០២៦ ',
  frameId: 'frame-2',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

const validInput: CoverInput = {
  school: 'School',
  grade: '11J',
  subjects: ['Math', 'Khmer'],
  name: 'Sokha',
  year: '2025 - 2026',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

describe('parseSubjects', () => {
  it('splits on commas, trims, and drops empty entries', () => {
    expect(parseSubjects(' a, , b ,, c, ')).toEqual(['a', 'b', 'c']);
    expect(parseSubjects(' , , ')).toEqual([]);
  });

  it('returns an empty array for oversized raw input', () => {
    expect(parseSubjects('a'.repeat(LIMITS.subjectsTextMax + 1))).toEqual([]);
  });
});

describe('validateCoverForm', () => {
  it('returns required errors for an empty form', () => {
    const result = validateCoverForm({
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
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toMatchObject({
        school: expect.any(String),
        grade: expect.any(String),
        subjects: expect.any(String),
        name: expect.any(String),
        year: expect.any(String),
      });
      expect(result.errors.frameId).toBeUndefined();
      expect(result.errors.paperSize).toBeUndefined();
      expect(result.errors.fontSizePt).toBeUndefined();
      expect(result.errors.textGapPt).toBeUndefined();
      expect(result.errors.textColor).toBeUndefined();
    }
  });

  it('trims fields and parses subjects for a valid form', () => {
    const result = validateCoverForm(validState);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.input).toEqual({
        school: 'វិទ្យាល័យកំពង់ស្ពឺ',
        grade: '11J',
        subjects: ['ភាសាខ្មែរ', 'គណិតវិទ្យា'],
        name: 'សុខ សុវណ្ណ',
        year: '២០២៥ - ២០២៦',
        frameId: 'frame-2',
        customFrame: null,
        paperSize: 'a5',
        fontSizePt: 20,
        textGapPt: 0,
        textColor: '#000000',
      });
    }
  });

  it('enforces field, subject and count limits', () => {
    const tooLongField = validateCoverForm({
      ...validState,
      school: 'x'.repeat(LIMITS.fieldMax + 1),
    });
    expect(tooLongField.ok).toBe(false);
    if (!tooLongField.ok) expect(tooLongField.errors.school).toBeDefined();

    const tooLongSubject = validateCoverForm({
      ...validState,
      subjectsText: 'x'.repeat(LIMITS.subjectMax + 1),
    });
    expect(tooLongSubject.ok).toBe(false);
    if (!tooLongSubject.ok) expect(tooLongSubject.errors.subjects).toBeDefined();

    const tooMany = Array.from({ length: LIMITS.maxSubjects + 1 }, (_, index) => `s${index}`).join(
      ',',
    );
    const tooManySubjects = validateCoverForm({ ...validState, subjectsText: tooMany });
    expect(tooManySubjects.ok).toBe(false);
    if (!tooManySubjects.ok) expect(tooManySubjects.errors.subjects).toBeDefined();

    const oversizedText = validateCoverForm({
      ...validState,
      subjectsText: 'a'.repeat(LIMITS.subjectsTextMax + 1),
    });
    expect(oversizedText.ok).toBe(false);
    if (!oversizedText.ok) expect(oversizedText.errors.subjects).toBeDefined();
  });

  it('rejects an unknown frame id', () => {
    const result = validateCoverForm({
      ...validState,
      frameId: 'frame-nope' as unknown as CoverFormState['frameId'],
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.frameId).toBeDefined();
  });

  it('validates paper sizes, integer style ranges, and canonical colors', () => {
    const invalidCases: Array<Partial<CoverFormState>> = [
      { paperSize: 'a3' as never },
      { fontSizePt: 11 },
      { fontSizePt: 33 },
      { fontSizePt: 20.5 },
      { fontSizePt: Number.NaN },
      { fontSizePt: Number.POSITIVE_INFINITY },
      { fontSizePt: '20' as unknown as number },
      { textGapPt: -1 },
      { textGapPt: 13 },
      { textGapPt: 1.5 },
      { textGapPt: Number.NaN },
      { textColor: 'red' },
      { textColor: '#fff' },
      { textColor: '#GGGGGG' },
    ];
    for (const patch of invalidCases) {
      const result = validateCoverForm({ ...validState, ...patch });
      expect(result.ok).toBe(false);
    }

    const valid = validateCoverForm({
      ...validState,
      paperSize: 'letter',
      fontSizePt: 32,
      textGapPt: 12,
      textColor: '#AbCdEf',
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.input.paperSize).toBe('letter');
      expect(valid.input.fontSizePt).toBe(32);
      expect(valid.input.textGapPt).toBe(12);
      expect(valid.input.textColor).toBe('#abcdef');
    }

    for (const paperSize of ['a5', 'a4', 'b5', 'letter'] as const) {
      expect(validateCoverForm({ ...validState, paperSize }).ok).toBe(true);
    }
    expect(validateCoverForm({ ...validState, fontSizePt: 12 }).ok).toBe(true);
    expect(validateCoverForm({ ...validState, textGapPt: 12 }).ok).toBe(true);
  });

  it('validates custom frame selection and canonicalizes retained assets', () => {
    const custom = validateCoverForm({
      ...validState,
      frameId: 'custom',
      customFrame: customAsset,
    });
    expect(custom.ok).toBe(true);
    if (custom.ok) {
      expect(custom.input.frameId).toBe('custom');
      expect(custom.input.customFrame).toBe(customAsset);
    }

    const customMissing = validateCoverForm({
      ...validState,
      frameId: 'custom',
      customFrame: null,
    });
    expect(customMissing.ok).toBe(false);
    if (!customMissing.ok) expect(customMissing.errors.customFrame).toBeDefined();

    const customInvalid = validateCoverForm({
      ...validState,
      frameId: 'custom',
      customFrame: { ...customAsset, mime: 'image/jpeg' },
    });
    expect(customInvalid.ok).toBe(false);
    if (!customInvalid.ok) expect(customInvalid.errors.customFrame).toBeDefined();

    const retained = validateCoverForm({
      ...validState,
      frameId: 'frame-2',
      customFrame: customAsset,
    });
    expect(retained.ok).toBe(true);
    if (retained.ok) {
      expect(retained.input.frameId).toBe('frame-2');
      expect(retained.input.customFrame).toBeNull();
    }
  });
});

describe('validateCoverInput bounds ordering', () => {
  it('accepts and re-trims valid structured input without allocating extra trim passes', () => {
    const result = validateCoverInput({ ...validInput, school: '  School  ' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.input.school).toBe('School');
  });

  it('rejects malformed inputs safely without throwing', () => {
    expect(validateCoverInput(null as unknown as CoverInput).ok).toBe(false);
    expect(validateCoverInput([] as unknown as CoverInput).ok).toBe(false);
    expect(validateCoverInput({ ...validInput, subjects: [1] as unknown as string[] }).ok).toBe(
      false,
    );
    expect(
      validateCoverInput({ ...validInput, subjects: undefined as unknown as string[] }).ok,
    ).toBe(false);
    expect(
      validateCoverInput({ ...validInput, frameId: 'bad' as unknown as CoverInput['frameId'] }).ok,
    ).toBe(false);
    expect(
      validateCoverInput({
        ...validInput,
        frameId: 'custom',
        customFrame: { ...customAsset, width: 10 },
      }).ok,
    ).toBe(false);
  });

  it('requires all new style/frame fields and accepts custom bytes', () => {
    const missingFontSize: Partial<CoverInput> = { ...validInput };
    delete missingFontSize.fontSizePt;
    expect(validateCoverInput(missingFontSize as CoverInput).ok).toBe(false);
    expect(validateCoverInput({ ...validInput, paperSize: 'a3' as never }).ok).toBe(false);
    expect(validateCoverInput({ ...validInput, textColor: '#12345' }).ok).toBe(false);

    const result = validateCoverInput({
      ...validInput,
      frameId: 'custom',
      customFrame: customAsset,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.input.frameId).toBe('custom');
      expect(result.input.customFrame?.bytes).toBe(customAsset.bytes);
      expect(result.input.customFrame?.bytes.byteLength).toBe(10);
    }
  });

  it('canonicalizes retained custom assets for built-in frames', () => {
    const result = validateCoverInput({
      ...validInput,
      frameId: 'frame-1',
      customFrame: customAsset,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.input.customFrame).toBeNull();
  });

  it('rejects oversized subject arrays and strings before trim/map allocation', () => {
    const trimSpy = vi.spyOn(String.prototype, 'trim');
    try {
      const manySubjects = Array.from({ length: 1000 }, (_, index) => `s${index}`);
      const tooMany = validateCoverInput({ ...validInput, subjects: manySubjects });
      expect(tooMany.ok).toBe(false);
      if (!tooMany.ok) {
        expect(tooMany.errors.subjects).toBe(`អាចបញ្ចូលមុខវិជ្ជាបានច្រើនបំផុត ${LIMITS.maxSubjects}`);
      }
      expect(trimSpy).not.toHaveBeenCalled();

      const oversizedSubject = validateCoverInput({
        ...validInput,
        subjects: ['a'.repeat(1_000_000)],
      });
      expect(oversizedSubject.ok).toBe(false);
      if (!oversizedSubject.ok) {
        expect(oversizedSubject.errors.subjects).toContain(String(LIMITS.subjectMax));
      }
      expect(trimSpy).not.toHaveBeenCalled();
    } finally {
      trimSpy.mockRestore();
    }
  });

  it('preserves subject error precedence with blank entries and long subjects', () => {
    const longTailed = [...Array.from({ length: 21 }, () => 'ok'), 'x'.repeat(81)];
    const result = validateCoverInput({ ...validInput, subjects: longTailed });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.subjects).toBe(`អាចបញ្ចូលមុខវិជ្ជាបានច្រើនបំផុត ${LIMITS.maxSubjects}`);
    }

    const withBlanks = [...Array.from({ length: 20 }, () => 'ok'), '   ', '\u3000'];
    const accepted = validateCoverInput({ ...validInput, subjects: withBlanks });
    expect(accepted.ok).toBe(true);

    const allBlank = validateCoverInput({
      ...validInput,
      subjects: [' ', '\n', '\u00a0'],
    });
    expect(allBlank.ok).toBe(false);
    if (!allBlank.ok) expect(allBlank.errors.subjects).toBe('សូមបញ្ចូលមុខវិជ្ជា');
  });

  it('uses a 100ms default preview debounce', () => {
    expect(LIMITS.debounceMs).toBe(100);
  });
});
