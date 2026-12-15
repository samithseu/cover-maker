import { describe, expect, it, vi } from 'vite-plus/test';
import {
  createCompilerRuntime,
  WorkerEngineError,
  type CompilerRuntimeDeps,
  type RuntimeCompiler,
} from '../../../src/engine/worker/compilerRuntime';

function makeCompiler(overrides: Partial<RuntimeCompiler> = {}) {
  const compiler: RuntimeCompiler = {
    init: vi.fn(async () => {}),
    addSource: vi.fn(),
    mapShadow: vi.fn(),
    compile: vi.fn(async () => ({ result: undefined })),
    ...overrides,
  };
  return compiler;
}

function makeDeps(overrides: Partial<CompilerRuntimeDeps> = {}): Partial<CompilerRuntimeDeps> {
  const wasmResponse = new Response(new Uint8Array([1, 2, 3]));
  const compiler = makeCompiler();
  return {
    loadCompilerWasm: vi.fn(async () => wasmResponse),
    loadFontBuffers: vi.fn(async () => [new Uint8Array([4, 5])]),
    createCompiler: vi.fn(() => compiler),
    createBeforeBuild: vi.fn((fonts: Uint8Array[]) => ['before', fonts]),
    isWebAssemblySupported: () => true,
    mainTypPath: '/main.typ',
    templateSource: 'template',
    ...overrides,
  };
}

describe('compiler runtime', () => {
  it('single-flights initialization and sends wasm, fonts, and template source', async () => {
    let resolveInit: (() => void) | undefined;
    const compiler = makeCompiler({
      init: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveInit = resolve;
          }),
      ),
    });
    const deps = makeDeps({ createCompiler: vi.fn(() => compiler) });
    const runtime = createCompilerRuntime(deps);
    expect(runtime.isInitialized()).toBe(false);

    const first = runtime.initialize();
    const second = runtime.initialize();
    expect(runtime.isInitialized()).toBe(true);
    await vi.waitFor(() => expect(compiler.init).toHaveBeenCalledTimes(1));
    expect(deps.createCompiler).toHaveBeenCalledTimes(1);
    expect(deps.loadCompilerWasm).toHaveBeenCalledTimes(1);
    expect(deps.loadFontBuffers).toHaveBeenCalledTimes(1);
    expect(compiler.init).toHaveBeenCalledTimes(1);

    resolveInit?.();
    await expect(Promise.all([first, second])).resolves.toEqual([compiler, compiler]);
    expect(compiler.addSource).toHaveBeenCalledWith('/main.typ', 'template');
    const initOptions = (compiler.init as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
      getModule: () => Promise<Response>;
      beforeBuild: unknown[];
    };
    expect(initOptions.beforeBuild).toEqual(['before', [new Uint8Array([4, 5])]]);
    expect(await initOptions.getModule()).toBeInstanceOf(Response);
  });

  it('resets failed initialization so a retry can succeed', async () => {
    const compiler = makeCompiler();
    const createCompiler = vi
      .fn<() => RuntimeCompiler>()
      .mockImplementationOnce(() => {
        throw new Error('create failed');
      })
      .mockImplementationOnce(() => compiler);
    const runtime = createCompilerRuntime(makeDeps({ createCompiler }));
    await expect(runtime.initialize()).rejects.toMatchObject({
      name: 'WorkerEngineError',
      code: 'ENGINE_LOAD_FAILED',
      message: 'create failed',
    });
    expect(runtime.isInitialized()).toBe(false);
    await expect(runtime.initialize()).resolves.toBe(compiler);
    expect(createCompiler).toHaveBeenCalledTimes(2);
  });

  it('reports unsupported WebAssembly and preserves WorkerEngineError diagnostics', async () => {
    const unsupported = createCompilerRuntime(makeDeps({ isWebAssemblySupported: () => false }));
    await expect(unsupported.initialize()).rejects.toMatchObject({
      code: 'UNSUPPORTED',
      message: 'WebAssembly is not supported in this browser.',
    });

    const detail = new WorkerEngineError('ENGINE_LOAD_FAILED', 'bad wasm', ['detail']);
    const failing = createCompilerRuntime(
      makeDeps({
        loadCompilerWasm: vi.fn(async () => {
          throw detail;
        }),
      }),
    );
    const error = await failing.initialize().catch((caught: unknown) => caught);
    expect(error).toBe(detail);
    expect((error as WorkerEngineError).diagnostics).toEqual(['detail']);
  });
});
