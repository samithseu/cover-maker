import {
  FORM_DRAFT_KEY,
  isDefaultCoverState,
  parseCoverDraft,
  serializeCoverDraft,
} from '../../../domain/cover/draft';
import type { CoverFormState } from '../../../domain/cover/types';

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
