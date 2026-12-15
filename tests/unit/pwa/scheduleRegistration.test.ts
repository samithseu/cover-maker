import { describe, expect, it, vi } from 'vite-plus/test';
import {
  scheduleServiceWorkerRegistration,
  type SchedulerDocument,
  type SchedulerWindow,
} from '../../../src/pwa/scheduleRegistration';

function createWindow(options: { idle?: boolean } = {}) {
  const loadListeners: Array<() => void> = [];
  const requestIdleCallback = options.idle === false ? undefined : vi.fn(() => 1);
  const setTimeout = vi.fn(() => 1);
  const addEventListener = vi.fn(
    (_type: 'load', listener: () => void, _opts?: { once?: boolean }) => {
      loadListeners.push(listener);
    },
  );
  const targetWindow: SchedulerWindow = {
    requestIdleCallback,
    setTimeout,
    addEventListener,
  };
  return { targetWindow, requestIdleCallback, setTimeout, addEventListener, loadListeners };
}

describe('service worker scheduling', () => {
  it('uses requestIdleCallback with a 2s timeout when document is complete', () => {
    const windowLike = createWindow();
    const register = vi.fn(async () => null);
    const doc: SchedulerDocument = { readyState: 'complete' };
    scheduleServiceWorkerRegistration({
      register,
      targetWindow: windowLike.targetWindow,
      targetDocument: doc,
    });
    expect(windowLike.requestIdleCallback).toHaveBeenCalledTimes(1);
    expect(windowLike.requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 2000,
    });
    expect(windowLike.setTimeout).not.toHaveBeenCalled();
    expect(windowLike.addEventListener).not.toHaveBeenCalled();
    const callback = (windowLike.requestIdleCallback as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as () => void;
    callback();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('falls back to setTimeout(0) and waits for load while the document is loading', () => {
    const windowLike = createWindow({ idle: false });
    const register = vi.fn(async () => null);
    const doc: SchedulerDocument = { readyState: 'loading' };
    scheduleServiceWorkerRegistration({
      register,
      targetWindow: windowLike.targetWindow,
      targetDocument: doc,
    });
    expect(windowLike.addEventListener).toHaveBeenCalledWith('load', expect.any(Function), {
      once: true,
    });
    expect(windowLike.setTimeout).not.toHaveBeenCalled();

    windowLike.loadListeners[0]?.();
    expect(windowLike.setTimeout).toHaveBeenCalledWith(expect.any(Function), 0);
    const scheduled = (windowLike.setTimeout as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as () => void;
    scheduled();
    expect(register).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no window is available', () => {
    expect(() => scheduleServiceWorkerRegistration()).not.toThrow();
  });
});
