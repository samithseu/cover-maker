import type { PaperSizeId } from './types';

export interface PaperSizeEntry {
  readonly id: PaperSizeId;
  readonly label: string;
  readonly panelWidthMm: number;
  readonly panelHeightMm: number;
  readonly pageWidthMm: number;
  readonly pageHeightMm: number;
}

export interface PrintPageDimensions {
  readonly widthMm: number;
  readonly heightMm: number;
}

export const PAPER_SIZES: readonly PaperSizeEntry[] = Object.freeze([
  Object.freeze({
    id: 'a5',
    label: 'A5',
    panelWidthMm: 148.5,
    panelHeightMm: 210,
    pageWidthMm: 297,
    pageHeightMm: 210,
  }),
  Object.freeze({
    id: 'a4',
    label: 'A4',
    panelWidthMm: 210,
    panelHeightMm: 297,
    pageWidthMm: 420,
    pageHeightMm: 297,
  }),
  Object.freeze({
    id: 'b5',
    label: 'B5',
    panelWidthMm: 176,
    panelHeightMm: 250,
    pageWidthMm: 352,
    pageHeightMm: 250,
  }),
  Object.freeze({
    id: 'letter',
    label: 'Letter',
    panelWidthMm: 215.9,
    panelHeightMm: 279.4,
    pageWidthMm: 431.8,
    pageHeightMm: 279.4,
  }),
]);

export const DEFAULT_PAPER_SIZE: PaperSizeId = 'a5';

const PAPER_BY_ID = new Map<string, PaperSizeEntry>(PAPER_SIZES.map((entry) => [entry.id, entry]));

export function isPaperSize(value: unknown): value is PaperSizeId {
  return typeof value === 'string' && PAPER_BY_ID.has(value);
}

export function getPaperSize(id: PaperSizeId): PaperSizeEntry {
  const entry = PAPER_BY_ID.get(id);
  if (!entry) {
    throw new Error(`Unknown paper size: ${String(id)}`);
  }
  return entry;
}

export function getPrintPageDimensions(id: PaperSizeId): PrintPageDimensions {
  const entry = getPaperSize(id);
  return { widthMm: entry.pageWidthMm, heightMm: entry.pageHeightMm };
}
