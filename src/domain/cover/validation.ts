import { validateCustomFrameMeta } from './customFrame';
import { CUSTOM_FRAME_ID, isFrameId } from './frames';
import { LIMITS, TEXT_STYLE_LIMITS } from './limits';
import { isPaperSize } from './papers';
import { normalizeHexColor } from './style';
import type {
  CoverFormState,
  CoverInput,
  CustomFrameAsset,
  FieldErrors,
  ValidationResult,
} from './types';

const TRIM_WHITESPACE =
  '\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';

function trimBounds(text: string): [number, number] {
  let start = 0;
  let end = text.length;
  while (start < end && TRIM_WHITESPACE.includes(text[start] ?? '')) {
    start += 1;
  }
  while (end > start && TRIM_WHITESPACE.includes(text[end - 1] ?? '')) {
    end -= 1;
  }
  return [start, end];
}

/**
 * Split comma-separated subjects, trim each item, and drop empty entries.
 * This intentionally avoids the legacy behavior of rendering blank covers for
 * empty segments such as "a,,b,".
 */
export function parseSubjects(raw: string): string[] {
  if (raw.length > LIMITS.subjectsTextMax) {
    return [];
  }
  return raw
    .split(',')
    .map((subject) => subject.trim())
    .filter((subject) => subject.length > 0);
}

interface ValidateFieldsInput {
  school: unknown;
  grade: unknown;
  subjects: string[];
  name: unknown;
  year: unknown;
  frameId: unknown;
  customFrame: unknown;
  paperSize: unknown;
  fontSizePt: unknown;
  textGapPt: unknown;
  textColor: unknown;
}

function validateFields(fields: ValidateFieldsInput): ValidationResult {
  const errors: FieldErrors = {};

  const checkField = (
    key: 'school' | 'grade' | 'name' | 'year',
    value: unknown,
    requiredMessage: string,
    tooLongMessage: string,
  ): string => {
    const text = typeof value === 'string' ? value : '';
    const [start, end] = trimBounds(text);
    const trimmedLength = end - start;
    if (trimmedLength === 0) {
      errors[key] = requiredMessage;
      return '';
    }
    if (trimmedLength > LIMITS.fieldMax) {
      errors[key] = tooLongMessage;
      return '';
    }
    return start === 0 && end === text.length ? text : text.slice(start, end);
  };

  const school = checkField(
    'school',
    fields.school,
    'សូមបញ្ចូលឈ្មោះសាលារៀន',
    `ឈ្មោះសាលារៀនអាចមានច្រើនបំផុត ${LIMITS.fieldMax} តួអក្សរ`,
  );
  const grade = checkField(
    'grade',
    fields.grade,
    'សូមបញ្ចូលថ្នាក់',
    `ឈ្មោះថ្នាក់អាចមានច្រើនបំផុត ${LIMITS.fieldMax} តួអក្សរ`,
  );
  const name = checkField(
    'name',
    fields.name,
    'សូមបញ្ចូលឈ្មោះ',
    `ឈ្មោះអាចមានច្រើនបំផុត ${LIMITS.fieldMax} តួអក្សរ`,
  );
  const year = checkField(
    'year',
    fields.year,
    'សូមបញ្ចូលឆ្នាំសិក្សា',
    `ឆ្នាំសិក្សាអាចមានច្រើនបំផុត ${LIMITS.fieldMax} តួអក្សរ`,
  );

  let subjects: string[] = [];
  const collected: string[] = [];
  let nonEmptyCount = 0;
  let tooLong = false;
  for (const subject of fields.subjects) {
    const [start, end] = trimBounds(subject);
    const trimmedLength = end - start;
    if (trimmedLength === 0) {
      continue;
    }
    nonEmptyCount += 1;
    if (nonEmptyCount > LIMITS.maxSubjects) {
      break;
    }
    if (trimmedLength > LIMITS.subjectMax) {
      tooLong = true;
    } else if (!tooLong) {
      collected.push(start === 0 && end === subject.length ? subject : subject.slice(start, end));
    }
  }
  if (nonEmptyCount > LIMITS.maxSubjects) {
    errors.subjects = `អាចបញ្ចូលមុខវិជ្ជាបានច្រើនបំផុត ${LIMITS.maxSubjects}`;
  } else if (nonEmptyCount === 0) {
    errors.subjects = 'សូមបញ្ចូលមុខវិជ្ជា';
  } else if (tooLong) {
    errors.subjects = `មុខវិជ្ជានីមួយៗអាចមានច្រើនបំផុត ${LIMITS.subjectMax} តួអក្សរ`;
  } else {
    subjects = collected;
  }

  let frameId: CoverInput['frameId'] | undefined;
  let customFrame: CustomFrameAsset | null = null;
  if (fields.frameId === CUSTOM_FRAME_ID) {
    if (validateCustomFrameMeta(fields.customFrame)) {
      frameId = CUSTOM_FRAME_ID;
      customFrame = fields.customFrame;
    } else {
      errors.customFrame = 'សូមជ្រើសរើសរូបភាពស៊ុម PNG ឬ JPEG ដែលត្រឹមត្រូវ';
    }
  } else if (isFrameId(fields.frameId)) {
    frameId = fields.frameId;
  } else {
    errors.frameId = 'សូមជ្រើសរើសប្រភេទស៊ុម';
  }

  if (!isPaperSize(fields.paperSize)) {
    errors.paperSize = 'សូមជ្រើសរើសទំហំក្រដាសត្រឹមត្រូវ';
  }

  const checkNumber = (
    key: 'fontSizePt' | 'textGapPt',
    value: unknown,
    min: number,
    max: number,
    message: string,
  ): number | null => {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      !Number.isInteger(value) ||
      value < min ||
      value > max
    ) {
      errors[key] = message;
      return null;
    }
    return value;
  };

  const fontSizePt = checkNumber(
    'fontSizePt',
    fields.fontSizePt,
    TEXT_STYLE_LIMITS.fontSizeMinPt,
    TEXT_STYLE_LIMITS.fontSizeMaxPt,
    `ទំហំអក្សរត្រូវតែជាចំនួនគត់ពី ${TEXT_STYLE_LIMITS.fontSizeMinPt} ដល់ ${TEXT_STYLE_LIMITS.fontSizeMaxPt} pt`,
  );
  const textGapPt = checkNumber(
    'textGapPt',
    fields.textGapPt,
    TEXT_STYLE_LIMITS.textGapMinPt,
    TEXT_STYLE_LIMITS.textGapMaxPt,
    `គម្លាតរវាងបន្ទាត់ត្រូវតែជាចំនួនគត់ពី ${TEXT_STYLE_LIMITS.textGapMinPt} ដល់ ${TEXT_STYLE_LIMITS.textGapMaxPt} pt`,
  );

  const textColor = normalizeHexColor(fields.textColor);
  if (!textColor) {
    errors.textColor = 'ពណ៌អក្សរត្រូវតែជាទម្រង់ #rrggbb';
  }

  if (
    Object.keys(errors).length > 0 ||
    !frameId ||
    !isPaperSize(fields.paperSize) ||
    fontSizePt === null ||
    textGapPt === null ||
    !textColor
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    input: {
      school,
      grade,
      subjects,
      name,
      year,
      frameId,
      customFrame: frameId === CUSTOM_FRAME_ID ? customFrame : null,
      paperSize: fields.paperSize,
      fontSizePt,
      textGapPt,
      textColor,
    },
  };
}

export function validateCoverForm(state: CoverFormState): ValidationResult {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { ok: false, errors: { frameId: 'ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវ' } };
  }
  const subjectsText = typeof state.subjectsText === 'string' ? state.subjectsText : '';
  if (subjectsText.length > LIMITS.subjectsTextMax) {
    return {
      ok: false,
      errors: {
        subjects: `អត្ថបទមុខវិជ្ជាវែងពេក (អតិបរមា ${LIMITS.subjectsTextMax} តួអក្សរ)`,
      },
    };
  }
  return validateFields({
    school: state.school,
    grade: state.grade,
    subjects: parseSubjects(subjectsText),
    name: state.name,
    year: state.year,
    frameId: state.frameId,
    customFrame: state.customFrame,
    paperSize: state.paperSize,
    fontSizePt: state.fontSizePt,
    textGapPt: state.textGapPt,
    textColor: state.textColor,
  });
}

/**
 * Worker-side defense-in-depth validation for an already structured input.
 */
export function validateCoverInput(input: CoverInput): ValidationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: { frameId: 'ទម្រង់ទិន្នន័យមិនត្រឹមត្រូវ' } };
  }
  const subjects = Array.isArray(input.subjects) ? input.subjects : null;
  if (!subjects || subjects.some((subject) => typeof subject !== 'string')) {
    return { ok: false, errors: { subjects: 'ទម្រង់មុខវិជ្ជាមិនត្រឹមត្រូវ' } };
  }
  return validateFields({
    school: input.school,
    grade: input.grade,
    subjects,
    name: input.name,
    year: input.year,
    frameId: input.frameId,
    customFrame: input.customFrame,
    paperSize: input.paperSize,
    fontSizePt: input.fontSizePt,
    textGapPt: input.textGapPt,
    textColor: input.textColor,
  });
}
