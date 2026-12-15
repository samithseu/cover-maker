import { DEFAULT_PAPER_SIZE } from './papers';
import type { CoverFormState, FrameId } from './types';

export const DEFAULT_FRAME_ID: FrameId = 'frame-1';
export const DEFAULT_FONT_SIZE_PT = 20;
export const DEFAULT_TEXT_GAP_PT = 0;
export const DEFAULT_TEXT_COLOR = '#000000';

export const FORM_DRAFT_KEY = 'cover-maker:form-draft:v1';
export const FORM_DRAFT_VERSION = 1 as const;
export const DEFAULT_DRAFT_DEBOUNCE_MS = 200;

export function emptyFormState(): CoverFormState {
  return {
    school: '',
    grade: '',
    subjectsText: '',
    name: '',
    year: '',
    frameId: DEFAULT_FRAME_ID,
    customFrame: null,
    paperSize: DEFAULT_PAPER_SIZE,
    fontSizePt: DEFAULT_FONT_SIZE_PT,
    textGapPt: DEFAULT_TEXT_GAP_PT,
    textColor: DEFAULT_TEXT_COLOR,
  };
}
