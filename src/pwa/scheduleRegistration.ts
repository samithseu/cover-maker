import { registerServiceWorker } from './registerServiceWorker';

export interface SchedulerWindow {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number;
  setTimeout: (callback: () => void, timeout?: number) => number;
  addEventListener: (type: 'load', listener: () => void, options?: { once?: boolean }) => void;
}

export interface SchedulerDocument {
  readyState: DocumentReadyState;
}

export interface ScheduleServiceWorkerRegistrationOptions {
  register?: () => Promise<unknown>;
  targetWindow?: SchedulerWindow;
  targetDocument?: SchedulerDocument;
}

export function scheduleServiceWorkerRegistration(
  options: ScheduleServiceWorkerRegistrationOptions = {},
): void {
  const targetWindow =
    options.targetWindow ??
    (typeof window !== 'undefined' ? (window as unknown as SchedulerWindow) : undefined);
  if (!targetWindow) {
    return;
  }
  const targetDocument =
    options.targetDocument ??
    (typeof document !== 'undefined' ? { readyState: document.readyState } : undefined);
  const register = options.register ?? registerServiceWorker;

  const run = (): void => {
    void register();
  };

  const schedule = (): void => {
    if (typeof targetWindow.requestIdleCallback === 'function') {
      targetWindow.requestIdleCallback(run, { timeout: 2000 });
    } else {
      targetWindow.setTimeout(run, 0);
    }
  };

  if (!targetDocument || targetDocument.readyState === 'complete') {
    schedule();
  } else {
    targetWindow.addEventListener('load', schedule, { once: true });
  }
}
