import type { EngineStatus, ProgressStage } from '../../../engine/index';

export const PREVIEW_IDLE_TEXT = 'បំពេញព័ត៌មាន ដើម្បីមើលគម្របជាមុន';
export const PREVIEW_READY_TEXT = 'គម្របរួចរាល់';
export const PREVIEW_PREPARING_TEXT = 'កំពុងរៀបចំគម្រប...';

export const PREVIEW_PROGRESS_TEXT: Readonly<Record<ProgressStage, string>> = Object.freeze({
  wasm: 'កំពុងផ្ទុកម៉ាស៊ីន Typst...',
  fonts: 'កំពុងផ្ទុកពុម្ពអក្សរ...',
  frame: 'កំពុងផ្ទុកស៊ុម...',
  compile: 'កំពុងបង្កើតគម្រប...',
});

export function previewStatusText(status: EngineStatus, progress: ProgressStage | null): string {
  if (status === 'error') {
    return '';
  }
  if (status === 'ready') {
    return PREVIEW_READY_TEXT;
  }
  if (status === 'loading' || status === 'compiling') {
    return progress ? PREVIEW_PROGRESS_TEXT[progress] : PREVIEW_PREPARING_TEXT;
  }
  return PREVIEW_IDLE_TEXT;
}
