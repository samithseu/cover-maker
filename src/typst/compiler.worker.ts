import { MemoryAccessModel, initOptions, loadFonts } from '@myriaddreamin/typst.ts';
import {
  CompileFormatEnum,
  createTypstCompiler,
  type TypstCompiler,
} from '@myriaddreamin/typst.ts/compiler';
import { CUSTOM_FRAME_ID, getCustomFrameVirtualPath, getFrameAsset } from '../cover/frames';
import type { CoverInput } from '../cover/types';
import { validateCoverInput } from '../cover/validation';
import { loadCompilerWasm, loadFontBuffers, loadFrameBuffer } from './assets';
import type {
  EngineError,
  EngineErrorCode,
  ProgressStage,
  WorkerRequest,
  WorkerResponse,
} from './protocol';
import { COVER_TEMPLATE, MAIN_TYP_PATH, buildTypstInputs } from './template';

interface WorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

interface CompileJob {
  id: number;
  type: 'compile-preview' | 'compile-pdf';
  input: CoverInput;
}

class WorkerEngineError extends Error {
  readonly code: EngineErrorCode;
  readonly diagnostics?: string[];

  constructor(code: EngineErrorCode, message: string, diagnostics?: string[]) {
    super(message);
    this.name = 'WorkerEngineError';
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

const scope = self as unknown as WorkerScope;

let compilerPromise: Promise<TypstCompiler> | undefined;
let processing = false;
let pendingPreview: CompileJob | null = null;
let latestPreviewId: number | null = null;
const pendingPdf: CompileJob[] = [];

function isWorkerRequest(value: unknown): value is WorkerRequest {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<WorkerRequest>;
  return (
    typeof candidate.id === 'number' &&
    Number.isFinite(candidate.id) &&
    (candidate.type === 'compile-preview' || candidate.type === 'compile-pdf') &&
    candidate.input !== undefined
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function extractDiagnostics(diagnostics: unknown): string[] | undefined {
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

function sendProgress(id: number, stage: ProgressStage): void {
  scope.postMessage({ id, type: 'progress', stage });
}

function sendError(id: number, error: EngineError): void {
  scope.postMessage({ id, type: 'error', error });
}

function copyToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function initializeCompiler(): Promise<TypstCompiler> {
  if (!compilerPromise) {
    compilerPromise = (async () => {
      if (typeof WebAssembly === 'undefined') {
        throw new WorkerEngineError('UNSUPPORTED', 'WebAssembly is not supported in this browser.');
      }
      const [wasmResponse, fontBuffers] = await Promise.all([
        loadCompilerWasm(),
        loadFontBuffers(),
      ]);
      const compiler = createTypstCompiler();
      await compiler.init({
        getModule: () => wasmResponse,
        beforeBuild: [
          initOptions.withAccessModel(new MemoryAccessModel()),
          loadFonts(fontBuffers, { assets: false }),
        ],
      });
      compiler.addSource(MAIN_TYP_PATH, COVER_TEMPLATE);
      return compiler;
    })().catch((error: unknown) => {
      compilerPromise = undefined;
      if (error instanceof WorkerEngineError) {
        throw error;
      }
      throw new WorkerEngineError('ENGINE_LOAD_FAILED', errorMessage(error).slice(0, 500));
    });
  }
  return compilerPromise;
}

async function processJob(job: CompileJob): Promise<void> {
  try {
    const frameChoice = job.input.frameId;
    let frameVirtualPath: string;
    let frameBytesPromise: Promise<Uint8Array> | undefined;
    let customFrameBytes: Uint8Array | undefined;
    if (frameChoice === CUSTOM_FRAME_ID) {
      const customFrame = job.input.customFrame;
      if (!customFrame) {
        throw new WorkerEngineError('INVALID_INPUT', 'Custom frame asset is missing.');
      }
      frameVirtualPath = getCustomFrameVirtualPath(customFrame.mime);
      customFrameBytes = customFrame.bytes;
    } else {
      frameVirtualPath = getFrameAsset(frameChoice).virtualPath;
      frameBytesPromise = loadFrameBuffer(frameChoice);
    }
    const isCompilerCold = !compilerPromise;
    if (isCompilerCold) {
      sendProgress(job.id, 'wasm');
    }
    const compiler = await initializeCompiler();
    if (isCompilerCold) {
      sendProgress(job.id, 'fonts');
    }
    if (job.type === 'compile-preview' && job.id !== latestPreviewId) {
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
    if (job.type === 'compile-preview' && job.id !== latestPreviewId) {
      return;
    }
    const buffer = copyToArrayBuffer(compiled.result);
    if (job.type === 'compile-pdf') {
      scope.postMessage({ id: job.id, type: 'pdf', pdf: buffer }, [buffer]);
    } else {
      scope.postMessage({ id: job.id, type: 'preview', vector: buffer }, [buffer]);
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
}

async function drainQueue(): Promise<void> {
  if (processing) {
    return;
  }
  processing = true;
  try {
    while (pendingPreview || pendingPdf.length > 0) {
      const nextJob = pendingPdf.shift() ?? pendingPreview;
      if (!nextJob) {
        break;
      }
      if (nextJob === pendingPreview) {
        pendingPreview = null;
      }
      await processJob(nextJob);
    }
  } finally {
    processing = false;
  }
}

function enqueue(request: WorkerRequest): void {
  const validation = validateCoverInput(request.input);
  if (!validation.ok) {
    const firstError = Object.values(validation.errors).find(Boolean);
    sendError(request.id, {
      code: 'INVALID_INPUT',
      message: firstError ?? 'Invalid cover input.',
    });
    return;
  }
  const job: CompileJob = {
    id: request.id,
    type: request.type,
    input: validation.input,
  };
  if (request.type === 'compile-preview') {
    if (pendingPreview) {
      sendError(pendingPreview.id, {
        code: 'STALE',
        message: 'Preview request superseded.',
      });
    }
    pendingPreview = job;
    latestPreviewId = job.id;
  } else {
    pendingPdf.push(job);
  }
  void drainQueue();
}

scope.addEventListener('message', (event) => {
  if (!isWorkerRequest(event.data)) {
    return;
  }
  enqueue(event.data);
});
