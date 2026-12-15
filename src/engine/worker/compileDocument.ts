import { CompileFormatEnum } from '@myriaddreamin/typst.ts/compiler';
import { CUSTOM_FRAME_ID, resolveFrameVirtualPath } from '../../domain/cover/frames';
import type { CoverInput, FrameId } from '../../domain/cover/types';
import { loadFrameBuffer } from '../assets/loaders';
import type { EngineError, ProgressStage, WorkerResponse } from '../protocol';
import { buildTypstInputs, MAIN_TYP_PATH } from '../template/template';
import { errorMessage, WorkerEngineError, type CompilerRuntime } from './compilerRuntime';

export interface CompileJob {
  id: number;
  type: 'compile-preview' | 'compile-pdf';
  input: CoverInput;
}

export interface WorkerScope {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

export interface CompileDocumentDeps {
  scope: WorkerScope;
  runtime: Pick<CompilerRuntime, 'initialize' | 'isInitialized'>;
  isLatestPreview: (id: number) => boolean;
  loadFrameBuffer?: (frameId: FrameId) => Promise<Uint8Array>;
}

export function extractDiagnostics(diagnostics: unknown): string[] | undefined {
  if (!Array.isArray(diagnostics)) {
    return undefined;
  }
  const messages = diagnostics
    .slice(0, 10)
    .map((entry) => {
      if (typeof entry === 'string') {
        return entry;
      }
      if (entry && typeof entry === 'object' && 'message' in entry) {
        const message = (entry as { message?: unknown }).message;
        return typeof message === 'string' ? message : '';
      }
      return '';
    })
    .filter((message) => message.length > 0)
    .map((message) => message.slice(0, 500));
  return messages.length > 0 ? messages : undefined;
}

export function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export function createCompileDocumentProcessor(
  deps: CompileDocumentDeps,
): (job: CompileJob) => Promise<void> {
  const resolveFrame = deps.loadFrameBuffer ?? loadFrameBuffer;

  const sendProgress = (id: number, stage: ProgressStage): void => {
    deps.scope.postMessage({ id, type: 'progress', stage });
  };
  const sendError = (id: number, error: EngineError): void => {
    deps.scope.postMessage({ id, type: 'error', error });
  };

  return async function processJob(job: CompileJob): Promise<void> {
    try {
      const frameChoice = job.input.frameId;
      let frameBytesPromise: Promise<Uint8Array> | undefined;
      let customFrameBytes: Uint8Array | undefined;
      if (frameChoice === CUSTOM_FRAME_ID) {
        const customFrame = job.input.customFrame;
        if (!customFrame) {
          throw new WorkerEngineError('INVALID_INPUT', 'Custom frame asset is missing.');
        }
        customFrameBytes = customFrame.bytes;
      } else {
        frameBytesPromise = resolveFrame(frameChoice);
      }
      const frameVirtualPath = resolveFrameVirtualPath(frameChoice, job.input.customFrame);
      const isCompilerCold = !deps.runtime.isInitialized();
      if (isCompilerCold) {
        sendProgress(job.id, 'wasm');
      }
      const compiler = await deps.runtime.initialize();
      if (isCompilerCold) {
        sendProgress(job.id, 'fonts');
      }
      if (job.type === 'compile-preview' && !deps.isLatestPreview(job.id)) {
        return;
      }
      sendProgress(job.id, 'frame');
      const frameBytes = customFrameBytes ?? (await frameBytesPromise);
      if (!frameBytes) {
        throw new WorkerEngineError('COMPILE_FAILED', 'Frame asset is unavailable.');
      }
      compiler.mapShadow(frameVirtualPath, frameBytes);

      sendProgress(job.id, 'compile');
      const format = job.type === 'compile-pdf' ? CompileFormatEnum.pdf : CompileFormatEnum.vector;
      const compiled = await compiler.compile({
        mainFilePath: MAIN_TYP_PATH,
        format,
        inputs: buildTypstInputs(job.input),
        diagnostics: 'full',
      });
      if (!compiled.result) {
        const diagnostics = extractDiagnostics(compiled.diagnostics);
        sendError(job.id, {
          code: 'COMPILE_FAILED',
          message: 'Typst failed to compile the cover document.',
          diagnostics,
        });
        return;
      }
      if (job.type === 'compile-preview' && !deps.isLatestPreview(job.id)) {
        return;
      }
      const buffer = copyToArrayBuffer(compiled.result);
      if (job.type === 'compile-pdf') {
        deps.scope.postMessage({ id: job.id, type: 'pdf', pdf: buffer }, [buffer]);
      } else {
        deps.scope.postMessage({ id: job.id, type: 'preview', vector: buffer }, [buffer]);
      }
    } catch (error) {
      if (error instanceof WorkerEngineError) {
        sendError(job.id, {
          code: error.code,
          message: error.message,
          diagnostics: error.diagnostics,
        });
        return;
      }
      sendError(job.id, {
        code: 'COMPILE_FAILED',
        message: errorMessage(error).slice(0, 500),
      });
    }
  };
}
