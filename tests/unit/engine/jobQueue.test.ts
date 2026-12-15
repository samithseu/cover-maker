import { describe, expect, it, vi } from 'vite-plus/test';
import type { CoverInput } from '../../../src/domain/cover/types';
import type { EngineError } from '../../../src/engine/protocol';
import { createCompileJobQueue, type CompileJob } from '../../../src/engine/worker/jobQueue';

const input: CoverInput = {
  school: '  School  ',
  grade: '11J',
  subjects: ['Math', 'Khmer'],
  name: 'Sokha',
  year: '2025',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('compile job queue', () => {
  it('validates requests before enqueueing and reports INVALID_INPUT', () => {
    const processJob = vi.fn(async () => {});
    const errors: Array<{ id: number; error: EngineError }> = [];
    const queue = createCompileJobQueue({
      processJob,
      sendError: (id, error) => errors.push({ id, error }),
    });
    queue.enqueue({
      id: 1,
      type: 'compile-preview',
      input: { ...input, school: '' },
    });
    expect(processJob).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
    expect(errors[0]?.id).toBe(1);
    expect(errors[0]?.error.code).toBe('INVALID_INPUT');
    expect(errors[0]?.error.message).toBe('សូមបញ្ចូលឈ្មោះសាលារៀន');
  });

  it('runs jobs serially, trims inputs through validation, and prioritizes PDFs', async () => {
    const firstGate = deferred<void>();
    const processed: CompileJob[] = [];
    const processJob = vi.fn(async (job: CompileJob) => {
      processed.push(job);
      if (job.id === 1) {
        await firstGate.promise;
      }
    });
    const errors: Array<{ id: number; error: EngineError }> = [];
    const queue = createCompileJobQueue({
      processJob,
      sendError: (id, error) => errors.push({ id, error }),
    });

    queue.enqueue({ id: 1, type: 'compile-preview', input });
    expect(processed.map((job) => job.id)).toEqual([1]);
    // Queued preview that will be superseded while job 1 is still running.
    queue.enqueue({ id: 2, type: 'compile-preview', input });
    // A later preview supersedes pending preview id 2 and becomes pending.
    queue.enqueue({ id: 3, type: 'compile-preview', input });
    // PDFs jump ahead of the pending preview in FIFO order.
    queue.enqueue({ id: 4, type: 'compile-pdf', input });
    queue.enqueue({ id: 5, type: 'compile-pdf', input });
    expect(errors).toEqual([
      { id: 2, error: { code: 'STALE', message: 'Preview request superseded.' } },
    ]);
    expect(processed.map((job) => job.id)).toEqual([1]);

    firstGate.resolve();
    await vi.waitFor(() => expect(processed).toHaveLength(4));
    expect(processed.map((job) => job.id)).toEqual([1, 4, 5, 3]);
    expect(processed[0]?.input.school).toBe('School');
    expect(queue.isLatestPreview(3)).toBe(true);
    expect(queue.isLatestPreview(2)).toBe(false);
  });
});
