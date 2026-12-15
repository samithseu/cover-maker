import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  FORM_DRAFT_KEY,
  FORM_DRAFT_VERSION,
  clearCoverDraft,
  isDefaultCoverState,
  loadCoverDraft,
  parseCoverDraft,
  saveCoverDraft,
  serializeCoverDraft,
} from '../../src/cover/draftStorage';
import { emptyFormState, LIMITS } from '../../src/cover/validation';
import type { CoverFormState, CustomFrameAsset } from '../../src/cover/types';

function createMemoryStorage() {
  const data = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
  } as unknown as Storage;
  return { data, storage };
}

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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('draft storage serialization', () => {
  it('serializes and parses a versioned draft round-trip', () => {
    const state = filledState({ textColor: '#AABBCC' });
    const raw = serializeCoverDraft(state);
    const persisted = JSON.parse(raw) as Record<string, unknown>;
    expect(persisted.version).toBe(FORM_DRAFT_VERSION);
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
      __proto__: { polluted: true },
    });
    const state = parseCoverDraft(raw);
    expect(state).toEqual({
      ...emptyFormState(),
      name: 'Ok',
      customFrame: null,
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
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
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const customFrame: CustomFrameAsset = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      name: 'secret-frame.png',
      mime: 'image/png',
      bytes,
      width: 128,
      height: 128,
      sizeBytes: bytes.byteLength,
    };
    const raw = serializeCoverDraft({
      ...filledState(),
      frameId: 'custom',
      customFrame,
    });
    expect(raw).not.toContain('secret-frame.png');
    expect(raw).not.toContain('"custom"');
    expect(raw).not.toContain('customFrame');
    expect(raw).not.toContain('123e4567-e89b-12d3-a456-426614174000');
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

  it('bounds oversized values and removes default states', () => {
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

    expect(isDefaultCoverState(emptyFormState())).toBe(true);
    expect(isDefaultCoverState(filledState())).toBe(false);
    expect(
      isDefaultCoverState({
        ...emptyFormState(),
        customFrame: {
          id: '123e4567-e89b-12d3-a456-426614174000',
          name: 'frame.png',
          mime: 'image/png',
          bytes: new Uint8Array([1]),
          width: 64,
          height: 64,
          sizeBytes: 1,
        },
      }),
    ).toBe(false);
  });
});

describe('draft storage persistence guards', () => {
  it('loads, saves, and clears the draft key', () => {
    const { data, storage } = createMemoryStorage();
    const state = filledState();
    saveCoverDraft(state, storage);
    expect(data.has(FORM_DRAFT_KEY)).toBe(true);
    expect(loadCoverDraft(storage)).toEqual({ ...state, customFrame: null });

    saveCoverDraft(emptyFormState(), storage);
    expect(data.has(FORM_DRAFT_KEY)).toBe(false);
    expect(loadCoverDraft(storage)).toBeNull();

    saveCoverDraft(state, storage);
    clearCoverDraft(storage);
    expect(data.has(FORM_DRAFT_KEY)).toBe(false);
  });

  it('treats storage quota, security, and unavailable failures as silent no-ops', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const throwingStorage = {
      getItem: vi.fn(() => {
        throw new DOMException('blocked', 'SecurityError');
      }),
      setItem: vi.fn(() => {
        throw new DOMException('quota', 'QuotaExceededError');
      }),
      removeItem: vi.fn(() => {
        throw new DOMException('blocked', 'SecurityError');
      }),
    } as unknown as Storage;

    expect(() => saveCoverDraft(filledState(), throwingStorage)).not.toThrow();
    expect(() => clearCoverDraft(throwingStorage)).not.toThrow();
    expect(loadCoverDraft(throwingStorage)).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();

    vi.stubGlobal('localStorage', undefined);
    expect(loadCoverDraft()).toBeNull();
    expect(() => saveCoverDraft(filledState())).not.toThrow();
    expect(() => clearCoverDraft()).not.toThrow();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('handles a throwing global localStorage getter without throwing', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    try {
      expect(loadCoverDraft()).toBeNull();
      expect(() => saveCoverDraft(filledState())).not.toThrow();
      expect(() => clearCoverDraft()).not.toThrow();
    } finally {
      if (original) {
        Object.defineProperty(globalThis, 'localStorage', original);
      } else {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    }
  });
});
