import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { emptyFormState } from '../../../../src/domain/cover/defaults';
import { FORM_DRAFT_KEY } from '../../../../src/domain/cover/draft';
import {
  clearCoverDraft,
  loadCoverDraft,
  saveCoverDraft,
} from '../../../../src/features/cover/services/draftStorage';
import type { CoverFormState } from '../../../../src/domain/cover/types';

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

describe('localStorage draft repository', () => {
  it('loads, saves, and clears the draft key with exact field order', () => {
    const { data, storage } = createMemoryStorage();
    const state = filledState();
    saveCoverDraft(state, storage);
    expect(data.has(FORM_DRAFT_KEY)).toBe(true);
    const stored = data.get(FORM_DRAFT_KEY) ?? '';
    expect(Object.keys(JSON.parse(stored) as Record<string, unknown>)).toEqual([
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

  it('returns null for corrupt or oversized stored payloads without throwing', () => {
    const { storage } = createMemoryStorage();
    const writeRaw = (value: string) => storage.setItem(FORM_DRAFT_KEY, value);
    writeRaw('{bad json');
    expect(loadCoverDraft(storage)).toBeNull();
    writeRaw('x'.repeat(64 * 1024));
    expect(loadCoverDraft(storage)).toBeNull();
  });
});
