const UPDATE_THROTTLE_MS = 60_000;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!import.meta.env.PROD) {
    return Promise.resolve(null);
  }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  try {
    const baseUrl = import.meta.env.BASE_URL || '/';
    const scope = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const scriptUrl = new URL('sw.js', document.baseURI);
    return navigator.serviceWorker
      .register(scriptUrl, { scope, updateViaCache: 'none' })
      .then((registration) => {
        let lastUpdateCheck = 0;
        const checkForUpdate = (): void => {
          if (document.visibilityState !== 'visible') {
            return;
          }
          const now = Date.now();
          if (now - lastUpdateCheck < UPDATE_THROTTLE_MS) {
            return;
          }
          lastUpdateCheck = now;
          registration.update().catch(() => {
            // Update failures are intentionally silent; the current worker stays active.
          });
        };
        document.addEventListener('visibilitychange', checkForUpdate);
        return registration;
      })
      .catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}
