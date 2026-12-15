import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
  createServiceWorkerRegistrar,
  normalizeServiceWorkerBasePath,
  registerServiceWorker,
  resolveServiceWorkerRegistration,
  type ServiceWorkerRegistrarDeps,
} from '../../../src/pwa/registerServiceWorker';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function createFakeEnvironment(options: { registerFails?: boolean; throttleMs?: number } = {}) {
  const listeners: Array<() => void> = [];
  const registration = {
    update: vi.fn(async () => {}),
  };
  const register = vi.fn(async () => {
    if (options.registerFails) {
      throw new Error('registration failed');
    }
    return registration as unknown as ServiceWorkerRegistration;
  });
  const documentLike = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: vi.fn((type: 'visibilitychange', listener: () => void) => {
      if (type === 'visibilitychange') {
        listeners.push(listener);
      }
      return undefined;
    }),
  };
  const deps: ServiceWorkerRegistrarDeps = {
    isProd: true,
    baseUrl: '/cover-maker',
    origin: 'https://app.example',
    navigator: {
      serviceWorker: { register } as unknown as ServiceWorkerContainer,
    },
    document: documentLike as unknown as Pick<Document, 'visibilityState' | 'addEventListener'>,
    updateThrottleMs: options.throttleMs,
  };
  return { deps, register, registration, documentLike, listeners };
}

describe('service worker registration', () => {
  it('normalizes base paths and resolves scope/script URL from one source', () => {
    expect(normalizeServiceWorkerBasePath(undefined)).toBe('/');
    expect(normalizeServiceWorkerBasePath('')).toBe('/');
    expect(normalizeServiceWorkerBasePath('/')).toBe('/');
    expect(normalizeServiceWorkerBasePath('/cover-maker')).toBe('/cover-maker/');
    expect(normalizeServiceWorkerBasePath('cover-maker')).toBe('/cover-maker/');
    expect(normalizeServiceWorkerBasePath(' /custom/ ')).toBe('/custom/');

    expect(resolveServiceWorkerRegistration('/cover-maker', 'https://app.example')).toEqual({
      scope: '/cover-maker/',
      scriptUrl: 'https://app.example/cover-maker/sw.js',
    });
    expect(resolveServiceWorkerRegistration('/', 'https://app.example')).toEqual({
      scope: '/',
      scriptUrl: 'https://app.example/sw.js',
    });
  });

  it('registers once with updateViaCache none and attaches a single throttled visibility listener', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const env = createFakeEnvironment();
    const registerServiceWorker = createServiceWorkerRegistrar(() => env.deps);

    const first = registerServiceWorker();
    const second = registerServiceWorker();
    expect(first).toBe(second);
    await first;
    expect(env.register).toHaveBeenCalledTimes(1);
    expect(env.register).toHaveBeenCalledWith('https://app.example/cover-maker/sw.js', {
      scope: '/cover-maker/',
      updateViaCache: 'none',
    });
    expect(env.documentLike.addEventListener).toHaveBeenCalledTimes(1);
    expect(env.listeners).toHaveLength(1);

    const listener = env.listeners[0]!;
    listener();
    listener();
    expect(env.registration.update).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(59_999);
    listener();
    expect(env.registration.update).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2);
    listener();
    expect(env.registration.update).toHaveBeenCalledTimes(2);

    env.documentLike.visibilityState = 'hidden';
    vi.advanceTimersByTime(120_000);
    listener();
    expect(env.registration.update).toHaveBeenCalledTimes(2);

    // Calling registration again never accumulates a second listener.
    await registerServiceWorker();
    expect(env.documentLike.addEventListener).toHaveBeenCalledTimes(1);
  });

  it('returns null silently for dev mode, missing serviceWorker, missing document, or failed registration', async () => {
    const guardCases: Array<Partial<ServiceWorkerRegistrarDeps>> = [
      { isProd: false },
      { navigator: undefined },
      { navigator: {} as Pick<Navigator, 'serviceWorker'> },
      {
        navigator: {
          ...createFakeEnvironment().deps.navigator,
          onLine: false,
        } as Pick<Navigator, 'serviceWorker'> & { onLine?: boolean },
      },
      { document: undefined },
    ];
    for (const override of guardCases) {
      const env = createFakeEnvironment();
      const registrar = createServiceWorkerRegistrar(() => ({ ...env.deps, ...override }));
      await expect(registrar()).resolves.toBeNull();
      expect(env.register).not.toHaveBeenCalled();
    }

    const failing = createFakeEnvironment({ registerFails: true });
    const failingRegistrar = createServiceWorkerRegistrar(() => failing.deps);
    await expect(failingRegistrar()).resolves.toBeNull();
    expect(failing.documentLike.addEventListener).not.toHaveBeenCalled();
  });

  it('default registration is a silent no-op when browser APIs are unavailable', async () => {
    await expect(registerServiceWorker()).resolves.toBeNull();
  });
});
