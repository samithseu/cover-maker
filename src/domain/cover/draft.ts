import {
  DEFAULT_FONT_SIZE_PT,
  DEFAULT_FRAME_ID,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT_GAP_PT,
  FORM_DRAFT_VERSION,
  emptyFormState,
} from './defaults';
import { isFrameId } from './frames';
import { LIMITS, TEXT_STYLE_LIMITS } from './limits';
import { DEFAULT_PAPER_SIZE, isPaperSize } from './papers';
import { normalizeHexColor } from './style';
import type { CoverFormState, PersistedCoverDraftV1 } from './types';

export { DEFAULT_DRAFT_DEBOUNCE_MS, FORM_DRAFT_KEY, FORM_DRAFT_VERSION } from './defaults';

/**
 * Upper bound for raw draft JSON accepted from storage. The largest valid v1
 * payload with JSON-escaped control characters is well below this cap.
 */
export const FORM_DRAFT_MAX_RAW_LENGTH = 32 * 1024;

function sanitizeText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.length <= maxLength ? value : '';
}

function sanitizeInteger(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) {
    return value;
  }
  return fallback;
}

interface DraftFieldSource {
  school?: unknown;
  grade?: unknown;
  subjectsText?: unknown;
  name?: unknown;
  year?: unknown;
  frameId?: unknown;
  paperSize?: unknown;
  fontSizePt?: unknown;
  textGapPt?: unknown;
  textColor?: unknown;
}

function normalizeDraftFields(source: DraftFieldSource): PersistedCoverDraftV1 {
  return {
    version: FORM_DRAFT_VERSION,
    school: sanitizeText(source.school, LIMITS.fieldMax),
    grade: sanitizeText(source.grade, LIMITS.fieldMax),
    subjectsText: sanitizeText(source.subjectsText, LIMITS.subjectsTextMax),
    name: sanitizeText(source.name, LIMITS.fieldMax),
    year: sanitizeText(source.year, LIMITS.fieldMax),
    frameId: isFrameId(source.frameId) ? source.frameId : DEFAULT_FRAME_ID,
    paperSize: isPaperSize(source.paperSize) ? source.paperSize : DEFAULT_PAPER_SIZE,
    fontSizePt: sanitizeInteger(
      source.fontSizePt,
      TEXT_STYLE_LIMITS.fontSizeMinPt,
      TEXT_STYLE_LIMITS.fontSizeMaxPt,
      DEFAULT_FONT_SIZE_PT,
    ),
    textGapPt: sanitizeInteger(
      source.textGapPt,
      TEXT_STYLE_LIMITS.textGapMinPt,
      TEXT_STYLE_LIMITS.textGapMaxPt,
      DEFAULT_TEXT_GAP_PT,
    ),
    textColor: normalizeHexColor(source.textColor) ?? DEFAULT_TEXT_COLOR,
  };
}

export function normalizeCoverDraft(state: CoverFormState): PersistedCoverDraftV1 {
  return normalizeDraftFields(state);
}

export function draftToFormState(draft: PersistedCoverDraftV1): CoverFormState {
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
  const draft = normalizeDraftFields(state);
  const defaults = emptyFormState();
  return (
    draft.school === defaults.school &&
    draft.grade === defaults.grade &&
    draft.subjectsText === defaults.subjectsText &&
    draft.name === defaults.name &&
    draft.year === defaults.year &&
    draft.frameId === defaults.frameId &&
    draft.paperSize === defaults.paperSize &&
    draft.fontSizePt === defaults.fontSizePt &&
    draft.textGapPt === defaults.textGapPt &&
    draft.textColor === defaults.textColor
  );
}

export function serializeCoverDraft(state: CoverFormState): string {
  return JSON.stringify(normalizeDraftFields(state));
}

export function parseCoverDraft(raw: string | null | undefined): CoverFormState | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > FORM_DRAFT_MAX_RAW_LENGTH) {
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
  return draftToFormState(
    normalizeDraftFields({
      school: record.school,
      grade: record.grade,
      subjectsText: record.subjectsText,
      name: record.name,
      year: record.year,
      frameId: record.frameId,
      paperSize: record.paperSize,
      fontSizePt: record.fontSizePt,
      textGapPt: record.textGapPt,
      textColor: record.textColor,
    }),
  );
}
