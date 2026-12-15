import type { CoverInput } from '../cover/types';

export type EngineErrorCode =
  | 'INVALID_INPUT'
  | 'ENGINE_LOAD_FAILED'
  | 'COMPILE_FAILED'
  | 'TIMEOUT'
  | 'UNSUPPORTED'
  | 'STALE';

export interface EngineError {
  code: EngineErrorCode;
  message: string;
  diagnostics?: string[];
}

export type ProgressStage = 'wasm' | 'fonts' | 'frame' | 'compile';

export type WorkerRequest =
  | { id: number; type: 'compile-preview'; input: CoverInput }
  | { id: number; type: 'compile-pdf'; input: CoverInput };

export type WorkerResponse =
  | { id: number; type: 'progress'; stage: ProgressStage }
  | { id: number; type: 'preview'; vector: ArrayBuffer }
  | { id: number; type: 'pdf'; pdf: ArrayBuffer }
  | { id: number; type: 'error'; error: EngineError };

export type CompileTarget = 'preview' | 'pdf';

export interface CompileRequestInput {
  id: number;
  target: CompileTarget;
  input: CoverInput;
}
