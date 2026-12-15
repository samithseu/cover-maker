import { describe, expect, it, vi } from 'vite-plus/test';
import type { CoverInput } from '../../src/cover/types';
import type { ProgressStage, WorkerRequest, WorkerResponse } from '../../src/typst/protocol';
import {
  CoverEngineError,
  createCoverCompilerClient,
  type WorkerLike,
} from '../../src/typst/workerClient';

const input: CoverInput = {
  school: 'School',
  grade: '11J',
  subjects: ['Math'],
  name: 'Sokha',
  year: '2025 - 2026',
  frameId: 'frame-1',
  customFrame: null,
  paperSize: 'a5',
  fontSizePt: 20,
  textGapPt: 0,
  textColor: '#000000',
};

class FakeWorker implements WorkerLike {
  messages: WorkerRequest[] = [];
  terminated = false;
  messageListeners: Array<(event: MessageEvent<WorkerResponse>) => void> = [];
  errorListeners: Array<(event: Event) => void> = [];

  postMessage(message: WorkerRequest): void {
    this.messages.push(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  addEventListener(type: 'message', listener: (event: MessageEvent<WorkerResponse>) => void): void;
  addEventListener(type: 'error', listener: (event: Event) => void): void;
  addEventListener(
    type: 'message' | 'error',
    listener: ((event: MessageEvent<WorkerResponse>) => void) | ((event: Event) => void),
  ): void {
    if (type === 'message') {
      this.messageListeners.push(listener as (event: MessageEvent<WorkerResponse>) => void);
    } else {
      this.errorListeners.push(listener as (event: Event) => void);
    }
  }

  emitMessage(response: WorkerResponse): void {
    for (const listener of this.messageListeners) {
      listener({ data: response } as MessageEvent<WorkerResponse>);
    }
  }

  emitError(): void {
    for (const listener of this.errorListeners) {
      listener(new Event('error'));
    }
  }
}

function setup() {
  const workers: FakeWorker[] = [];
  const client = createCoverCompilerClient({
    createWorker: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    initTimeoutMs: 50,
    compileTimeoutMs: 50,
  });
  return { client, workers, worker: () => workers[workers.length - 1] as FakeWorker };
}

describe('CoverCompilerClient', () => {
  it('forwards preview requests, progress, and resolves transferred bytes', async () => {
    const { client, worker } = setup();
    const stages: ProgressStage[] = [];
    const promise = client.preview(input, (stage) => stages.push(stage));
    const active = worker();
    expect(active.messages[0]).toMatchObject({
      id: 1,
      type: 'compile-preview',
      input,
    });
    active.emitMessage({ id: 1, type: 'progress', stage: 'compile' });
    const buffer = new ArrayBuffer(3);
    new Uint8Array(buffer).set([1, 2, 3]);
    active.emitMessage({ id: 1, type: 'preview', vector: buffer });
    await expect(promise).resolves.toEqual(new Uint8Array([1, 2, 3]));
    expect(stages).toContain('compile');
  });

  it('treats superseded previews as STALE and ignores late replies', async () => {
    const { client, worker } = setup();
    const first = client.preview(input).catch((error: unknown) => error);
    const second = client.preview(input);
    const active = worker();
    expect(active.messages).toHaveLength(2);
    const firstResult = await first;
    expect(firstResult).toBeInstanceOf(CoverEngineError);
    expect((firstResult as CoverEngineError).code).toBe('STALE');

    // Late reply for the superseded id is ignored.
    active.emitMessage({ id: 1, type: 'preview', vector: new ArrayBuffer(1) });
    active.emitMessage({ id: 2, type: 'preview', vector: new ArrayBuffer(2) });
    await expect(second).resolves.toHaveLength(2);
  });

  it('forwards style fields and custom frame bytes without detaching', async () => {
    const { client, worker } = setup();
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const customInput: CoverInput = {
      ...input,
      frameId: 'custom',
      customFrame: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'frame.png',
        mime: 'image/png',
        bytes,
        width: 100,
        height: 100,
        sizeBytes: bytes.byteLength,
      },
      paperSize: 'letter',
      fontSizePt: 28,
      textGapPt: 4,
      textColor: '#ff0000',
    };
    const preview = client.preview(customInput);
    const second = client.preview(input);
    const first = worker().messages[0];
    expect(first?.input).toEqual(customInput);
    expect(first?.input.customFrame?.bytes).toBe(bytes);
    expect(bytes.byteLength).toBe(11);

    const pdf = client.exportPdf(customInput);
    const pdfMessage = worker().messages[2];
    expect(pdfMessage?.type).toBe('compile-pdf');
    expect(pdfMessage?.input.customFrame?.bytes.byteLength).toBe(11);
    expect(bytes.byteLength).toBe(11);

    worker().emitMessage({ id: 3, type: 'pdf', pdf: new ArrayBuffer(2) });
    await expect(pdf).resolves.toHaveLength(2);
    worker().emitMessage({ id: 2, type: 'preview', vector: new ArrayBuffer(1) });
    await expect(second).resolves.toHaveLength(1);
    await expect(preview).rejects.toMatchObject({ code: 'STALE' });
  });

  it('supports PDF export responses', async () => {
    const { client, worker } = setup();
    const promise = client.exportPdf(input);
    const active = worker();
    expect(active.messages[0]?.type).toBe('compile-pdf');
    active.emitMessage({ id: 1, type: 'pdf', pdf: new ArrayBuffer(5) });
    await expect(promise).resolves.toHaveLength(5);
  });

  it('maps worker error responses to CoverEngineError', async () => {
    const { client, worker } = setup();
    const promise = client.preview(input);
    worker().emitMessage({
      id: 1,
      type: 'error',
      error: { code: 'COMPILE_FAILED', message: 'boom', diagnostics: ['bad line'] },
    });
    await expect(promise).rejects.toMatchObject({
      name: 'CoverEngineError',
      code: 'COMPILE_FAILED',
      diagnostics: ['bad line'],
    });
  });

  it('times out, terminates the worker, and recreates it next time', async () => {
    vi.useFakeTimers();
    try {
      const { client, workers } = setup();
      const promise = client.preview(input);
      const outcome = promise.catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(60);
      const error = await outcome;
      expect(error).toBeInstanceOf(CoverEngineError);
      expect((error as CoverEngineError).code).toBe('TIMEOUT');
      expect(workers[0]?.terminated).toBe(true);
      expect(workers).toHaveLength(1);

      const retry = client.preview(input);
      expect(workers).toHaveLength(2);
      workers[1]?.emitMessage({ id: 2, type: 'preview', vector: new ArrayBuffer(1) });
      await expect(retry).resolves.toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('fails all pending requests on worker error and dispose', async () => {
    const { client, workers } = setup();
    const pending = client.preview(input).catch((error: unknown) => error);
    workers[0]?.emitError();
    const error = await pending;
    expect(error).toBeInstanceOf(CoverEngineError);
    expect((error as CoverEngineError).code).toBe('ENGINE_LOAD_FAILED');
    expect(workers[0]?.terminated).toBe(true);

    const second = client.exportPdf(input);
    const secondOutcome = second.catch((caught: unknown) => caught);
    expect(workers).toHaveLength(2);
    client.dispose();
    const disposedError = await secondOutcome;
    expect(disposedError).toBeInstanceOf(CoverEngineError);
    expect((disposedError as CoverEngineError).code).toBe('STALE');
    expect(workers[1]?.terminated).toBe(true);
  });
});
