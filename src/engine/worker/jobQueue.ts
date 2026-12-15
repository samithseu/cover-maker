import type { CoverInput } from '../../domain/cover/types';
import { validateCoverInput } from '../../domain/cover/validation';
import type { EngineError, WorkerRequest } from '../protocol';

export interface CompileJob {
  id: number;
  type: 'compile-preview' | 'compile-pdf';
  input: CoverInput;
}

export interface CompileJobQueueDeps {
  processJob(job: CompileJob): Promise<void>;
  sendError(id: number, error: EngineError): void;
}

export interface CompileJobQueue {
  enqueue(request: WorkerRequest): void;
  isLatestPreview(id: number): boolean;
}

export function createCompileJobQueue(deps: CompileJobQueueDeps): CompileJobQueue {
  let processing = false;
  let pendingPreview: CompileJob | null = null;
  let latestPreviewId: number | null = null;
  const pendingPdf: CompileJob[] = [];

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
        try {
          await deps.processJob(nextJob);
        } catch (error) {
          deps.sendError(nextJob.id, {
            code: 'COMPILE_FAILED',
            message: error instanceof Error ? error.message.slice(0, 500) : 'Worker job failed.',
          });
        }
      }
    } finally {
      processing = false;
    }
  }

  function enqueue(request: WorkerRequest): void {
    const validation = validateCoverInput(request.input);
    if (!validation.ok) {
      const firstError = Object.values(validation.errors).find(Boolean);
      deps.sendError(request.id, {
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
        deps.sendError(pendingPreview.id, {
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

  return {
    enqueue,
    isLatestPreview: (id: number) => id === latestPreviewId,
  };
}
