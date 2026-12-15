import { describe, expect, it } from 'vite-plus/test';
import {
  DEFAULT_PAPER_SIZE,
  PAPER_SIZES,
  getPaperSize,
  getPrintPageDimensions,
  isPaperSize,
} from '../../../../src/domain/cover/papers';

describe('pure paper catalog', () => {
  it('offers only the four supported paper sizes with A5 default', () => {
    expect(PAPER_SIZES.map((paper) => paper.id)).toEqual(['a5', 'a4', 'b5', 'letter']);
    expect(PAPER_SIZES).toHaveLength(4);
    expect(Object.isFrozen(PAPER_SIZES)).toBe(true);
    expect(DEFAULT_PAPER_SIZE).toBe('a5');
    for (const paper of PAPER_SIZES) {
      expect(Object.isFrozen(paper)).toBe(true);
      expect(isPaperSize(paper.id)).toBe(true);
      expect(getPaperSize(paper.id)).toBe(paper);
    }
  });

  it('defines exact panel and derived 2-up landscape page dimensions', () => {
    const expected = [
      { id: 'a5', panelWidthMm: 148.5, panelHeightMm: 210, pageWidthMm: 297, pageHeightMm: 210 },
      { id: 'a4', panelWidthMm: 210, panelHeightMm: 297, pageWidthMm: 420, pageHeightMm: 297 },
      { id: 'b5', panelWidthMm: 176, panelHeightMm: 250, pageWidthMm: 352, pageHeightMm: 250 },
      {
        id: 'letter',
        panelWidthMm: 215.9,
        panelHeightMm: 279.4,
        pageWidthMm: 431.8,
        pageHeightMm: 279.4,
      },
    ] as const;

    for (const item of expected) {
      const paper = getPaperSize(item.id);
      expect(paper).toMatchObject(item);
      expect(paper.pageWidthMm).toBeCloseTo(paper.panelWidthMm * 2, 6);
      expect(paper.pageHeightMm).toBeCloseTo(paper.panelHeightMm, 6);
      expect(getPrintPageDimensions(item.id)).toEqual({
        widthMm: item.pageWidthMm,
        heightMm: item.pageHeightMm,
      });
    }
  });

  it('rejects unknown paper ids', () => {
    expect(isPaperSize('a3')).toBe(false);
    expect(isPaperSize(undefined)).toBe(false);
    expect(isPaperSize(42)).toBe(false);
    expect(() => getPaperSize('a3' as never)).toThrow();
  });
});
