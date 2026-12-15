import { describe, expect, it } from 'vite-plus/test';
import {
  COVER_INPUT_KEY,
  COVER_TEMPLATE,
  MAIN_TYP_PATH,
  buildTypstInputs,
  createTypstPayload,
} from '../../src/typst/template';
import type { CoverInput, CustomFrameAsset } from '../../src/cover/types';

const customAsset: CustomFrameAsset = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'private-name.png',
  mime: 'image/png',
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  width: 100,
  height: 100,
  sizeBytes: 8,
};

const input: CoverInput = {
  school: 'វិទ្យាល័យ',
  grade: '11J',
  subjects: ['ភាសាខ្មែរ', 'គណិតវិទ្យា'],
  name: 'សុខ',
  year: '២០២៥ - ២០២៦',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

describe('Typst template contract', () => {
  it('reads JSON from sys.inputs and exposes the expected layout', () => {
    expect(MAIN_TYP_PATH).toBe('/main.typ');
    expect(COVER_INPUT_KEY).toBe('cover');
    expect(COVER_TEMPLATE).toContain('sys.inputs.at("cover")');
    expect(COVER_TEMPLATE).toContain('Khmer Mool 1');
    expect(COVER_TEMPLATE).toContain('font: ("Inter", "Khmer Mool 1")');
    expect(COVER_TEMPLATE).toContain('ថ្នាក់ទី: ');
    expect(COVER_TEMPLATE).toContain('សៀវភៅ: ');
    expect(COVER_TEMPLATE).toContain('ឈ្មោះ: ');
    expect(COVER_TEMPLATE).toContain('ឆ្នាំសិក្សា: ');
    expect(COVER_TEMPLATE).toContain('"Notebook Covers"');
    expect(COVER_TEMPLATE).not.toContain('@preview');
    expect(COVER_TEMPLATE).not.toContain('eval(');
  });

  it('contains allowlisted paper, frame, color, and style rules', () => {
    expect(COVER_TEMPLATE).toContain('a5: (width: 148.5mm, height: 210mm)');
    expect(COVER_TEMPLATE).toContain('a4: (width: 210mm, height: 297mm)');
    expect(COVER_TEMPLATE).toContain('b5: (width: 176mm, height: 250mm)');
    expect(COVER_TEMPLATE).toContain('letter: (width: 215.9mm, height: 279.4mm)');
    expect(COVER_TEMPLATE).toContain('"/assets/frames/frame-10.png"');
    expect(COVER_TEMPLATE).toContain('"/assets/frames/custom-frame.png"');
    expect(COVER_TEMPLATE).toContain('"/assets/frames/custom-frame.jpg"');
    expect(COVER_TEMPLATE).toContain('width: panel-width * 2');
    expect(COVER_TEMPLATE).toContain('height: panel-height');
    expect(COVER_TEMPLATE).toContain('clip: true');
    expect(COVER_TEMPLATE).toContain('row-gutter: text-gap * 1pt');
    expect(COVER_TEMPLATE).toContain('size: font-size * 1pt');
    expect(COVER_TEMPLATE).toContain('fill: cover-color');
    expect(COVER_TEMPLATE).toContain('rgb(value.at(0), value.at(1), value.at(2))');
    expect(COVER_TEMPLATE).toContain('invalid paper');
    expect(COVER_TEMPLATE).toContain('invalid textColor');
    expect(COVER_TEMPLATE).toContain('invalid frame');
    expect(COVER_TEMPLATE).toContain('read-number("fontSizePt", 12, 32)');
    expect(COVER_TEMPLATE).toContain('read-number("textGapPt", 0, 12)');
  });

  it('serializes payloads with allowlisted frame paths and cloned subjects', () => {
    const payload = createTypstPayload(input);
    expect(payload.frame).toBe('/assets/frames/frame-1.svg');
    expect(payload.subjects).toEqual(input.subjects);
    expect(payload.subjects).not.toBe(input.subjects);
    expect(payload.paper).toBe('a5');
    expect(payload.fontSizePt).toBe(20);
    expect(payload.textGapPt).toBe(0);
    expect(payload.textColor).toEqual([0, 0, 0]);

    const inputs = buildTypstInputs({ ...input, frameId: 'frame-10' });
    expect(Object.keys(inputs)).toEqual(['cover']);
    const decoded = JSON.parse(inputs.cover ?? '') as Record<string, unknown>;
    expect(decoded.frame).toBe('/assets/frames/frame-10.png');
    expect(decoded.subjects).toEqual(input.subjects);
    expect(Object.keys(decoded).sort()).toEqual([
      'fontSizePt',
      'frame',
      'grade',
      'name',
      'paper',
      'school',
      'subjects',
      'textColor',
      'textGapPt',
      'year',
    ]);
  });

  it('maps style, paper, and RGB color values without raw strings', () => {
    const payload = createTypstPayload({
      ...input,
      paperSize: 'letter',
      fontSizePt: 26,
      textGapPt: 6,
      textColor: '#AbCdEf',
    });
    expect(payload.paper).toBe('letter');
    expect(payload.fontSizePt).toBe(26);
    expect(payload.textGapPt).toBe(6);
    expect(payload.textColor).toEqual([171, 205, 239]);

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('#abcdef');
    expect(serialized).not.toContain('#AbCdEf');
  });

  it('resolves fixed custom frame paths and never serializes user metadata', () => {
    const pngPayload = createTypstPayload({
      ...input,
      frameId: 'custom',
      customFrame: customAsset,
    });
    expect(pngPayload.frame).toBe('/assets/frames/custom-frame.png');
    const serialized = JSON.stringify(pngPayload);
    expect(serialized).not.toContain(customAsset.name);
    expect(serialized).not.toContain(customAsset.id);

    const jpegPayload = createTypstPayload({
      ...input,
      frameId: 'custom',
      customFrame: { ...customAsset, mime: 'image/jpeg', name: 'photo.jpg' },
    });
    expect(jpegPayload.frame).toBe('/assets/frames/custom-frame.jpg');
    expect(JSON.stringify(jpegPayload)).not.toContain('photo.jpg');
  });

  it('rejects malformed custom-frame/color payload inputs', () => {
    expect(() => createTypstPayload({ ...input, frameId: 'custom', customFrame: null })).toThrow();
    expect(() => createTypstPayload({ ...input, textColor: 'red' })).toThrow();
  });
});
