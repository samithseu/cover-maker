export type FrameId =
  | 'frame-1'
  | 'frame-2'
  | 'frame-3'
  | 'frame-4'
  | 'frame-5'
  | 'frame-6'
  | 'frame-7'
  | 'frame-8'
  | 'frame-9'
  | 'frame-10';

export type FrameChoice = FrameId | 'custom';

export type PaperSizeId = 'a5' | 'a4' | 'b5' | 'letter';

export type CustomFrameMime = 'image/png' | 'image/jpeg';

export interface CustomFrameAsset {
  id: string;
  name: string;
  mime: CustomFrameMime;
  bytes: Uint8Array;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface CoverFormState {
  school: string;
  grade: string;
  subjectsText: string;
  name: string;
  year: string;
  frameId: FrameChoice;
  customFrame: CustomFrameAsset | null;
  paperSize: PaperSizeId;
  fontSizePt: number;
  textGapPt: number;
  textColor: string;
}

/**
 * Version 1 localStorage draft contract. Custom frames are session-only, so no
 * custom frame bytes, filenames, or custom frame choice are persisted.
 */
export interface PersistedCoverDraftV1 {
  version: 1;
  school: string;
  grade: string;
  subjectsText: string;
  name: string;
  year: string;
  frameId: FrameId;
  paperSize: PaperSizeId;
  fontSizePt: number;
  textGapPt: number;
  textColor: string;
}

export interface CoverInput {
  school: string;
  grade: string;
  subjects: string[];
  name: string;
  year: string;
  frameId: FrameChoice;
  customFrame: CustomFrameAsset | null;
  paperSize: PaperSizeId;
  fontSizePt: number;
  textGapPt: number;
  textColor: string;
}

export interface FieldErrors {
  school?: string;
  grade?: string;
  subjects?: string;
  name?: string;
  year?: string;
  frameId?: string;
  customFrame?: string;
  paperSize?: string;
  fontSizePt?: string;
  textGapPt?: string;
  textColor?: string;
}

export type ValidationResult = { ok: true; input: CoverInput } | { ok: false; errors: FieldErrors };
