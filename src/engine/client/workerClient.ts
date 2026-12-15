import type { CoverInput } from '../../domain/cover/types';
import { CoverEngineError } from '../errors';
import type { CompileTarget, ProgressStage, WorkerRequest, WorkerResponse } from '../protocol';
import { isWorkerResponse } from '../protocolGuards';

export { CoverEngineError };

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerResponse>) => void): void;
  addEventListener(type: 'messageerror', listener: (event: MessageEvent) => void): void;
  addEventListener(type: 'error', listener: (event: Event) => void): void;
}

export interface CoverCompilerClientOptions {
  createWorker?: () => WorkerLike;
  initTimeoutMs?: number;
  compileTimeoutMs?: number;
}

export interface CoverCompilerClient {
  preview(input: CoverInput, onProgress?: (stage: ProgressStage) => void): Promise<Uint8Array>;
  exportPdf(input: CoverInput, onProgress?: (stage: ProgressStage) => void): Promise<Uint8Array>;
  dispose(): void;
}

interface PendingRequest {
  type: CompileTarget;
  resolve: (bytes: Uint8Array) => void;
  reject: (error: CoverEngineError) => void;
  timer: ReturnType<typeof setTimeout>;
  onProgress?: (stage: ProgressStage) => void;
}

const DEFAULT_INIT_TIMEOUT_MS = 30_000;
const DEFAULT_COMPILE_TIMEOUT_MS = 15_000;

function defaultCreateWorker(): WorkerLike {
  return new Worker(new URL('../worker/compiler.worker.ts', import.meta.url), {
    type: 'module',
    name: 'cover-maker-typst',
  }) as unknown as WorkerLike;
}

class CoverCompilerClientImpl implements CoverCompilerClient {
  private readonly createWorker: () => WorkerLike;
  private readonly initTimeoutMs: number;
  private readonly compileTimeoutMs: number;
  private worker: WorkerLike | undefined;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private previewId: number | null = null;
  private engineLoaded = false;

  constructor(options: CoverCompilerClientOptions = {}) {
    this.createWorker = options.createWorker ?? defaultCreateWorker;
    this.initTimeoutMs = options.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS;
    this.compileTimeoutMs = options.compileTimeoutMs ?? DEFAULT_COMPILE_TIMEOUT_MS;
  }

  preview(input: CoverInput, onProgress?: (stage: ProgressStage) => void): Promise<Uint8Array> {
    if (this.previewId !== null) {
      this.rejectRequest(
        this.previewId,
        new CoverEngineError({ code: 'STALE', message: 'Preview request superseded.' }),
      );
    }
    return this.send('preview', input, onProgress).promise;
  }

  exportPdf(input: CoverInput, onProgress?: (stage: ProgressStage) => void): Promise<Uint8Array> {
    return this.send('pdf', input, onProgress).promise;
  }

  dispose(): void {
    const error = new CoverEngineError({
      code: 'STALE',
      message: 'Compiler client disposed.',
    });
    this.failAll(error);
    this.worker?.terminate();
    this.worker = undefined;
    this.engineLoaded = false;
  }

  private ensureWorker(): WorkerLike {
    if (!this.worker) {
      const worker = this.createWorker();
      worker.addEventListener('message', (event) => {
        this.handleMessage(event);
      });
      worker.addEventListener('messageerror', () => {
        this.handleMessageError();
      });
      worker.addEventListener('error', () => {
        this.handleWorkerError();
      });
      this.worker = worker;
    }
    return this.worker;
  }

  private send(
    target: CompileTarget,
    input: CoverInput,
    onProgress?: (stage: ProgressStage) => void,
  ): { id: number; promise: Promise<Uint8Array> } {
    const id = this.nextId++;
    let resolveFn!: (bytes: Uint8Array) => void;
    let rejectFn!: (error: CoverEngineError) => void;
    const promise = new Promise<Uint8Array>((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });

    const timeoutMs = this.engineLoaded ? this.compileTimeoutMs : this.initTimeoutMs;
    const timer = setTimeout(() => {
      if (!this.pending.has(id)) {
        return;
      }
      this.terminateAndFailAll(
        new CoverEngineError({
          code: 'TIMEOUT',
          message: 'Typst compilation timed out.',
        }),
      );
    }, timeoutMs);

    this.pending.set(id, {
      type: target,
      resolve: resolveFn,
      reject: rejectFn,
      timer,
      onProgress,
    });
    if (target === 'preview') {
      this.previewId = id;
    }

    try {
      this.ensureWorker().postMessage({
        id,
        type: target === 'preview' ? 'compile-preview' : 'compile-pdf',
        input,
      });
    } catch (error) {
      this.rejectRequest(
        id,
        new CoverEngineError({
          code: 'ENGINE_LOAD_FAILED',
          message: error instanceof Error ? error.message : 'Failed to start Typst worker.',
        }),
      );
    }
    return { id, promise };
  }

  private handleMessage(event: MessageEvent<unknown>): void {
    const message = event.data;
    if (!message || typeof message !== 'object') {
      return;
    }
    const candidateId = (message as { id?: unknown }).id;
    if (typeof candidateId !== 'number') {
      return;
    }
    const pending = this.pending.get(candidateId);
    if (!pending) {
      return;
    }
    if (!isWorkerResponse(message)) {
      this.rejectRequest(
        candidateId,
        new CoverEngineError({
          code: 'COMPILE_FAILED',
          message: 'Typst worker returned an invalid response.',
        }),
      );
      return;
    }
    if (message.type === 'progress') {
      if (message.stage === 'compile' || message.stage === 'frame') {
        this.engineLoaded = true;
      }
      pending.onProgress?.(message.stage);
      return;
    }

    clearTimeout(pending.timer);
    this.pending.delete(message.id);
    if (pending.type === 'preview' && this.previewId === message.id) {
      this.previewId = null;
    }

    if (message.type === 'preview' || message.type === 'pdf') {
      const expectedType = message.type === 'preview' ? 'preview' : 'pdf';
      if (pending.type !== expectedType) {
        pending.reject(
          new CoverEngineError({
            code: 'COMPILE_FAILED',
            message: 'Typst worker returned an unexpected artifact.',
          }),
        );
        return;
      }
      this.engineLoaded = true;
      const bytes = new Uint8Array(message.type === 'preview' ? message.vector : message.pdf);
      pending.resolve(bytes);
      return;
    }

    if (message.type === 'error') {
      pending.reject(new CoverEngineError(message.error));
    }
  }

  private handleWorkerError(): void {
    this.terminateAndFailAll(
      new CoverEngineError({
        code: 'ENGINE_LOAD_FAILED',
        message: 'Typst worker crashed.',
      }),
    );
  }

  private handleMessageError(): void {
    this.terminateAndFailAll(
      new CoverEngineError({
        code: 'ENGINE_LOAD_FAILED',
        message: 'Typst worker sent an unreadable message.',
      }),
    );
  }

  private rejectRequest(id: number, error: CoverEngineError): void {
    const pending = this.pending.get(id);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timer);
    this.pending.delete(id);
    if (pending.type === 'preview' && this.previewId === id) {
      this.previewId = null;
    }
    pending.reject(error);
  }

  private failAll(error: CoverEngineError): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.reject(error);
    }
    this.previewId = null;
  }

  private terminateAndFailAll(error: CoverEngineError): void {
    this.failAll(error);
    this.worker?.terminate();
    this.worker = undefined;
    this.engineLoaded = false;
  }
}

export function createCoverCompilerClient(
  options: CoverCompilerClientOptions = {},
): CoverCompilerClient {
  return new CoverCompilerClientImpl(options);
}
