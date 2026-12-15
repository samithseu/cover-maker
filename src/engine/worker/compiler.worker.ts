import { loadFrameBuffer } from '../assets/loaders';
import type { WorkerResponse } from '../protocol';
import { isWorkerRequest } from '../protocolGuards';
import { createCompileDocumentProcessor } from './compileDocument';
import { createCompilerRuntime } from './compilerRuntime';
import { createCompileJobQueue, type CompileJobQueue } from './jobQueue';

interface WorkerMessageScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerMessageScope;
const runtime = createCompilerRuntime();
let queue: CompileJobQueue;

const processJob = createCompileDocumentProcessor({
  scope,
  runtime,
  isLatestPreview: (id: number) => queue.isLatestPreview(id),
  loadFrameBuffer,
});

queue = createCompileJobQueue({
  processJob,
  sendError: (id, error) => {
    scope.postMessage({ id, type: 'error', error });
  },
});

scope.addEventListener('message', (event) => {
  if (!isWorkerRequest(event.data)) {
    return;
  }
  queue.enqueue(event.data);
});
