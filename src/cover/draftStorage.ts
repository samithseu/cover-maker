import { DEFAULT_FRAME_ID, isFrameId } from './frames';
import { DEFAULT_PAPER_SIZE, isPaperSize } from './papers';
import {
  DEFAULT_FONT_SIZE_PT,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT_GAP_PT,
  TEXT_STYLE_LIMITS,
  normalizeHexColor,
} from './style';
import { emptyFormState, LIMITS } from './validation';
import type { CoverFormState, PersistedCoverDraftV1 } from './types';

export const FORM_DRAFT_KEY = 'cover-maker:form-draft:v1';
export const FORM_DRAFT_VERSION = 1 as const;
export const DEFAULT_DRAFT_DEBOUNCE_MS = 200;

function sanitizeText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.length <= maxLength ? value : '';
}

function sanitizeInteger(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) {
    return value;
  }
  return fallback;
}

function normalizeDraft(state: CoverFormState): PersistedCoverDraftV1 {
  return {
    version: FORM_DRAFT_VERSION,
    school: sanitizeText(state.school, LIMITS.fieldMax),
    grade: sanitizeText(state.grade, LIMITS.fieldMax),
    subjectsText: sanitizeText(state.subjectsText, LIMITS.subjectsTextMax),
    name: sanitizeText(state.name, LIMITS.fieldMax),
    year: sanitizeText(state.year, LIMITS.fieldMax),
    frameId: isFrameId(state.frameId) ? state.frameId : DEFAULT_FRAME_ID,
    paperSize: isPaperSize(state.paperSize) ? state.paperSize : DEFAULT_PAPER_SIZE,
    fontSizePt: sanitizeInteger(
      state.fontSizePt,
      TEXT_STYLE_LIMITS.fontSizeMinPt,
      TEXT_STYLE_LIMITS.fontSizeMaxPt,
      DEFAULT_FONT_SIZE_PT,
    ),
    textGapPt: sanitizeInteger(
      state.textGapPt,
      TEXT_STYLE_LIMITS.textGapMinPt,
      TEXT_STYLE_LIMITS.textGapMaxPt,
      DEFAULT_TEXT_GAP_PT,
    ),
    textColor: normalizeHexColor(state.textColor) ?? DEFAULT_TEXT_COLOR,
  };
}

function draftToFormState(draft: PersistedCoverDraftV1): CoverFormState {
  return {
    school: draft.school,
    grade: draft.grade,
    subjectsText: draft.subjectsText,
    name: draft.name,
    year: draft.year,
    frameId: draft.frameId,
    customFrame: null,
    paperSize: draft.paperSize,
    fontSizePt: draft.fontSizePt,
    textGapPt: draft.textGapPt,
    textColor: draft.textColor,
  };
}

export function isDefaultCoverState(state: CoverFormState): boolean {
  const defaults = emptyFormState();
  return (
    state.school === defaults.school &&
    state.grade === defaults.grade &&
    state.subjectsText === defaults.subjectsText &&
    state.name === defaults.name &&
    state.year === defaults.year &&
    state.frameId === defaults.frameId &&
    state.customFrame === defaults.customFrame &&
    state.paperSize === defaults.paperSize &&
    state.fontSizePt === defaults.fontSizePt &&
    state.textGapPt === defaults.textGapPt &&
    state.textColor === defaults.textColor
  );
}

export function serializeCoverDraft(state: CoverFormState): string {
  return JSON.stringify(normalizeDraft(state));
}

export function parseCoverDraft(raw: string | null | undefined): CoverFormState | null {
  if (typeof raw !== 'string' || raw.length === 0) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== FORM_DRAFT_VERSION) {
    return null;
  }
  const draft: PersistedCoverDraftV1 = {
    version: FORM_DRAFT_VERSION,
    school: sanitizeText(record.school, LIMITS.fieldMax),
    grade: sanitizeText(record.grade, LIMITS.fieldMax),
    subjectsText: sanitizeText(record.subjectsText, LIMITS.subjectsTextMax),
    name: sanitizeText(record.name, LIMITS.fieldMax),
    year: sanitizeText(record.year, LIMITS.fieldMax),
    frameId: isFrameId(record.frameId) ? record.frameId : DEFAULT_FRAME_ID,
    paperSize: isPaperSize(record.paperSize) ? record.paperSize : DEFAULT_PAPER_SIZE,
    fontSizePt: sanitizeInteger(
      record.fontSizePt,
      TEXT_STYLE_LIMITS.fontSizeMinPt,
      TEXT_STYLE_LIMITS.fontSizeMaxPt,
      DEFAULT_FONT_SIZE_PT,
    ),
    textGapPt: sanitizeInteger(
      record.textGapPt,
      TEXT_STYLE_LIMITS.textGapMinPt,
      TEXT_STYLE_LIMITS.textGapMaxPt,
      DEFAULT_TEXT_GAP_PT,
    ),
    textColor: normalizeHexColor(record.textColor) ?? DEFAULT_TEXT_COLOR,
  };
  return draftToFormState(draft);
}

function resolveStorage(storage?: Storage): Storage | undefined {
  if (storage) {
    return storage;
  }
  try {
    return (globalThis as { localStorage?: Storage }).localStorage;
  } catch {
    return undefined;
  }
}

export function loadCoverDraft(storage?: Storage): CoverFormState | null {
  const target = resolveStorage(storage);
  if (!target) {
    return null;
  }
  try {
    return parseCoverDraft(target.getItem(FORM_DRAFT_KEY));
  } catch {
    return null;
  }
}

export function saveCoverDraft(state: CoverFormState, storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }
  try {
    if (isDefaultCoverState(state)) {
      target.removeItem(FORM_DRAFT_KEY);
      return;
    }
    target.setItem(FORM_DRAFT_KEY, serializeCoverDraft(state));
  } catch {
    // Storage quota, private-mode, and security errors must never break the editor.
  }
}

export function clearCoverDraft(storage?: Storage): void {
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.removeItem(FORM_DRAFT_KEY);
  } catch {
    // Storage removal failures are intentionally silent.
  }
}
