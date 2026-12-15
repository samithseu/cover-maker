import type { CoverFormState, FieldErrors } from '../../../domain/cover/types';

export type FieldMeta = readonly [keyof CoverFormState, keyof FieldErrors, string];

export const FIELD_META: readonly FieldMeta[] = Object.freeze([
  ['school', 'school', 'school'],
  ['grade', 'grade', 'grade'],
  ['subjectsText', 'subjects', 'book'],
  ['name', 'name', 'name'],
  ['year', 'year', 'year'],
  ['frameId', 'frameId', 'border-type'],
  ['customFrame', 'customFrame', 'custom-frame-file'],
  ['paperSize', 'paperSize', 'paper-size'],
  ['fontSizePt', 'fontSizePt', 'font-size'],
  ['textGapPt', 'textGapPt', 'text-gap'],
  ['textColor', 'textColor', 'text-color'],
]);
