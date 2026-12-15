import coverTemplate from './cover.typ?raw';
import { CUSTOM_FRAME_ID, getCustomFrameVirtualPath, getFrameAsset } from '../cover/frames';
import { hexToRgb } from '../cover/style';
import type { CoverInput, PaperSizeId } from '../cover/types';

export const MAIN_TYP_PATH = '/main.typ';
export const COVER_INPUT_KEY = 'cover';
export const COVER_TEMPLATE = coverTemplate;

export interface CoverTypstPayload {
  school: string;
  grade: string;
  subjects: string[];
  name: string;
  year: string;
  frame: string;
  paper: PaperSizeId;
  fontSizePt: number;
  textGapPt: number;
  textColor: [number, number, number];
}

export function createTypstPayload(input: CoverInput): CoverTypstPayload {
  let frame: string;
  if (input.frameId === CUSTOM_FRAME_ID) {
    if (!input.customFrame) {
      throw new Error('Custom frame asset is missing.');
    }
    frame = getCustomFrameVirtualPath(input.customFrame.mime);
  } else {
    frame = getFrameAsset(input.frameId).virtualPath;
  }
  const textColor = hexToRgb(input.textColor);
  if (!textColor) {
    throw new Error('Invalid text color.');
  }
  return {
    school: input.school,
    grade: input.grade,
    subjects: [...input.subjects],
    name: input.name,
    year: input.year,
    frame,
    paper: input.paperSize,
    fontSizePt: input.fontSizePt,
    textGapPt: input.textGapPt,
    textColor,
  };
}

export function buildTypstInputs(input: CoverInput): Record<string, string> {
  return {
    [COVER_INPUT_KEY]: JSON.stringify(createTypstPayload(input)),
  };
}
