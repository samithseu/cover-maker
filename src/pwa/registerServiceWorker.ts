export const UPDATE_THROTTLE_MS = 60_000;

export interface ServiceWorkerRegistrarDeps {
  isProd: boolean;
  baseUrl: string;
  origin: string;
  navigator?: Pick<Navigator, 'serviceWorker'> & { onLine?: boolean };
  document?: Pick<Document, 'visibilityState' | 'addEventListener'>;
  updateThrottleMs?: number;
}

export interface ServiceWorkerTargets {
  scope: string;
  scriptUrl: string;
}

export function normalizeServiceWorkerBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '/').trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function resolveServiceWorkerRegistration(
  baseUrl: string | undefined,
  origin: string,
): ServiceWorkerTargets {
  const scope = normalizeServiceWorkerBasePath(baseUrl);
  const scriptUrl = new URL(`${scope}sw.js`, origin).href;
  return { scope, scriptUrl };
}

export function createServiceWorkerRegistrar(
  readDeps: () => ServiceWorkerRegistrarDeps,
): () => Promise<ServiceWorkerRegistration | null> {
  let registrationPromise: Promise<ServiceWorkerRegistration | null> | undefined;
  let visibilityListenerAttached = false;
  let lastUpdateCheck = 0;

  return function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (registrationPromise) {
      return registrationPromise;
    }
    const deps = readDeps();
    if (
      !deps.isProd ||
      !deps.navigator?.serviceWorker ||
      deps.navigator.onLine === false ||
      !deps.document
    ) {
      registrationPromise = Promise.resolve(null);
      return registrationPromise;
    }
    const documentLike = deps.document;
    const container = deps.navigator.serviceWorker;
    const throttleMs = deps.updateThrottleMs ?? UPDATE_THROTTLE_MS;
    try {
      const { scope, scriptUrl } = resolveServiceWorkerRegistration(deps.baseUrl, deps.origin);
      registrationPromise = container
        .register(scriptUrl, { scope, updateViaCache: 'none' })
        .then((registration) => {
          if (!visibilityListenerAttached) {
            visibilityListenerAttached = true;
            const checkForUpdate = (): void => {
              if (documentLike.visibilityState !== 'visible') {
                return;
              }
              const now = Date.now();
              if (now - lastUpdateCheck < throttleMs) {
                return;
              }
              lastUpdateCheck = now;
              registration.update().catch(() => {
                // Update failures are intentionally silent; the current worker stays active.
              });
            };
            documentLike.addEventListener('visibilitychange', checkForUpdate);
          }
          return registration;
        })
        .catch(() => null);
    } catch {
      registrationPromise = Promise.resolve(null);
    }
    return registrationPromise;
  };
}

export const registerServiceWorker = createServiceWorkerRegistrar(() => ({
  isProd: import.meta.env.PROD,
  baseUrl: import.meta.env.BASE_URL || '/',
  origin: typeof location !== 'undefined' ? location.origin : '',
  navigator: typeof navigator !== 'undefined' ? navigator : undefined,
  document: typeof document !== 'undefined' ? document : undefined,
}));
