import { MemoryAccessModel, initOptions, loadFonts } from '@myriaddreamin/typst.ts';
import { createTypstCompiler } from '@myriaddreamin/typst.ts/compiler';
import { loadCompilerWasm, loadFontBuffers } from '../assets/loaders';
import type { EngineErrorCode } from '../protocol';
import { COVER_TEMPLATE, MAIN_TYP_PATH } from '../template/template';

export class WorkerEngineError extends Error {
  readonly code: EngineErrorCode;
  readonly diagnostics?: string[];

  constructor(code: EngineErrorCode, message: string, diagnostics?: string[]) {
    super(message);
    this.name = 'WorkerEngineError';
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export interface RuntimeCompiler {
  init: (options: Record<string, unknown>) => Promise<void>;
  addSource: (path: string, source: string) => void;
  mapShadow: (path: string, data: Uint8Array) => void;
  compile: (options: Record<string, unknown>) => Promise<{
    result?: Uint8Array;
    diagnostics?: unknown;
  }>;
}

export interface CompilerRuntimeDeps {
  loadCompilerWasm: () => Promise<Response>;
  loadFontBuffers: () => Promise<Uint8Array[]>;
  createCompiler: () => RuntimeCompiler;
  createBeforeBuild: (fontBuffers: Uint8Array[]) => unknown[];
  isWebAssemblySupported: () => boolean;
  mainTypPath: string;
  templateSource: string;
}

export interface CompilerRuntime {
  initialize(): Promise<RuntimeCompiler>;
  isInitialized(): boolean;
}

const DEFAULT_DEPS: CompilerRuntimeDeps = {
  loadCompilerWasm,
  loadFontBuffers,
  createCompiler: () => createTypstCompiler() as unknown as RuntimeCompiler,
  createBeforeBuild: (fontBuffers) => [
    initOptions.withAccessModel(new MemoryAccessModel()),
    loadFonts(fontBuffers, { assets: false }),
  ],
  isWebAssemblySupported: () => typeof WebAssembly !== 'undefined',
  mainTypPath: MAIN_TYP_PATH,
  templateSource: COVER_TEMPLATE,
};

export function createCompilerRuntime(
  overrides: Partial<CompilerRuntimeDeps> = {},
): CompilerRuntime {
  const deps: CompilerRuntimeDeps = { ...DEFAULT_DEPS, ...overrides };
  let compilerPromise: Promise<RuntimeCompiler> | undefined;

  const initialize = (): Promise<RuntimeCompiler> => {
    if (!compilerPromise) {
      compilerPromise = (async () => {
        if (!deps.isWebAssemblySupported()) {
          throw new WorkerEngineError(
            'UNSUPPORTED',
            'WebAssembly is not supported in this browser.',
          );
        }
        const [wasmResponse, fontBuffers] = await Promise.all([
          deps.loadCompilerWasm(),
          deps.loadFontBuffers(),
        ]);
        const compiler = deps.createCompiler();
        await compiler.init({
          getModule: () => wasmResponse,
          beforeBuild: deps.createBeforeBuild(fontBuffers),
        });
        compiler.addSource(deps.mainTypPath, deps.templateSource);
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
  };

  return {
    initialize,
    isInitialized: () => compilerPromise !== undefined,
  };
}
